import asyncio
from unittest.mock import patch
import json
import sys
import unittest
from aiohttp import web
from aiohttp.test_utils import TestServer
import test_chats as fixtures

class UnifiedTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        await fixtures.APITests.asyncSetUp(self)
        self.lm=sys.modules['chat_test_plugin.lm_chat']
        self.old_url=self.lm.LM_URL
        self.payloads=[];self.long=False
        app=web.Application()
        self.catalog = [
            {'type':'llm','key':'qwen3-8b','architecture':'qwen3','loaded_instances':[{'id':'hanzagent-qwen3-8b'}],'capabilities':{}},
            {'type':'embedding','key':'embed'}, {'type':'llm','key':'qwen-image','architecture':'qwen_image21'},
        ]
        self.chunks = None
        self.decision = '{"action":"chat","use_previous_image":false}'
        async def models(request):
            return web.json_response({'models': self.catalog})
        async def completion(request):
            body=await request.json();self.payloads.append(body)
            if body.get('response_format'):return web.json_response({'choices':[{'message':{'content':self.decision}}]})
            r=web.StreamResponse(headers={'Content-Type':'text/event-stream'});await r.prepare(request)
            try:
                tokens = ['测试']*100 if self.long else ['你好，','小林。']
                for choice in self.chunks or [{'delta':{'content':token}} for token in tokens]:
                    event={'choices':[choice]}
                    await r.write(('data: '+json.dumps(event,ensure_ascii=False)+'\n\n').encode());await asyncio.sleep(.03)
                await r.write(b'data: [DONE]\n\n')
            except ConnectionResetError:pass
            return r
        app.router.add_get('/api/v1/models',models);app.router.add_post('/v1/chat/completions',completion)
        async def unload(request):return web.json_response({})
        app.router.add_post('/api/v1/models/unload',unload)
        self.lm_server=TestServer(app);await self.lm_server.start_server();self.lm.LM_URL=str(self.lm_server.make_url('')).rstrip('/')
    async def asyncTearDown(self):
        await fixtures.APITests.asyncTearDown(self)
        self.lm.LM_URL=self.old_url
        await self.lm_server.close()
    create=fixtures.APITests.create
    async def wait_done(self,mid):
        for _ in range(100):
            m=self.backend.STORE.message(mid)
            if m['status'] not in ('running','submitting'):return m
            await asyncio.sleep(.04)
        self.fail('Turn did not finish')

    async def send_chat(self, chat, key, **options):
        response = await self.client.post(f"/qwen-cn/chats/{chat['id']}/send", json={
            'prompt': 'Synthetic question', 'mode': 'chat', 'request_key': key, **options})
        self.assertEqual(response.status, 202, await response.text())
        return (await response.json())['id']

    async def test_catalog_and_implicit_send_use_an_available_model(self):
        self.catalog = [{'type':'llm', 'key':'other'}, {'type':'llm', 'key':'updated',
                         'loaded_instances':[{'id':'already-loaded'}]}]
        result = await (await self.client.get('/qwen-cn/models')).json()
        self.assertEqual(result['default'], 'updated')
        chat = await self.create()
        with patch.object(self.lm, 'cli') as cli:
            mid = await self.send_chat(chat, 'auto-selection')
            done = await self.wait_done(mid)
            self.assertEqual(done['status'], 'completed')
            self.assertEqual(done['model'], 'updated')
            self.assertEqual(self.payloads[-1]['model'], 'already-loaded')
            self.catalog = []
            self.assertIsNone((await (await self.client.get('/qwen-cn/models')).json())['default'])
            duplicate = await self.client.post(f"/qwen-cn/chats/{chat['id']}/send", json={
                'prompt':'Synthetic question', 'mode':'chat', 'request_key':'auto-selection'})
            self.assertEqual(duplicate.status, 200)
            self.assertEqual((await duplicate.json())['id'], mid)
            cli.assert_not_called()

    async def test_catalog_tolerates_incomplete_entries_and_keeps_explicit_selection(self):
        self.catalog += [None, {}, {'type':'llm'}, {'type':'llm','key':' '},
                         {'type':'llm','key':'incomplete','loaded_instances':None},
                         {'type':'llm','key':'invalid-id','loaded_instances':[None,{}, {'id':4}]}]
        result = await (await self.client.get('/qwen-cn/models')).json()
        self.assertEqual([m['key'] for m in result['models']], ['qwen3-8b','incomplete','invalid-id'])
        self.assertEqual(result['default'], 'qwen3-8b')
        chat = await self.create()
        done = await self.wait_done(await self.send_chat(chat, 'current-key', model='qwen3-8b'))
        self.assertEqual(done['status'], 'completed')
        missing = await self.wait_done(await self.send_chat(chat, 'absent-key', model='retired'))
        self.assertEqual(missing['status'], 'failed')
        self.assertEqual(len(self.payloads), 1)

    async def test_regenerate_checks_original_model_before_erasing_answer(self):
        chat = await self.create()
        mid = await self.send_chat(chat, 'original-turn', model='qwen3-8b')
        await self.wait_done(mid)
        url = f'/qwen-cn/messages/{mid}/regenerate'
        body = {'request_key':'first-retry'}
        self.assertEqual((await self.client.post(url, json=body)).status, 202)
        original = await self.wait_done(mid)
        self.catalog = [{'type':'llm','key':'replacement','loaded_instances':[{'id':'new'}]}]
        self.assertEqual((await self.client.post(url, json=body)).status, 200)
        failed = await self.client.post(url, json={'request_key':'second-retry'})
        self.assertEqual(failed.status, 409)
        self.assertIn('编辑后重发', (await failed.json())['error'])
        self.assertEqual(self.backend.STORE.message(mid), original)
        self.assertEqual(len(self.payloads), 2)
        with patch.object(self.lm, 'chat_catalog', side_effect=asyncio.TimeoutError):
            response = await self.client.post(url, json={'request_key':'offline-retry'})
            self.assertEqual(response.status, 503)
        self.assertEqual(self.backend.STORE.message(mid), original)

    async def test_standalone_extension_chat_does_not_import_workspace_memory(self):
        chat = await self.create()
        with patch.dict(sys.modules, {'memory_commands': None}):
            mid = await self.send_chat(chat, 'standalone-chat')
            self.assertEqual((await self.wait_done(mid))['status'], 'completed')
            response = await self.client.post(f'/qwen-cn/messages/{mid}/regenerate',
                                              json={'request_key':'standalone-retry'})
            self.assertEqual(response.status, 202)
            self.assertEqual((await self.wait_done(mid))['status'], 'completed')
        self.assertEqual(len(self.payloads), 2)

    async def test_model_disappears_between_retry_check_and_load(self):
        chat = await self.create()
        mid = await self.send_chat(chat, 'before-removal')
        original = await self.wait_done(mid)
        self.assertTrue(original['answer'])
        self.catalog = []
        with patch.object(self.lm, 'chat_catalog', return_value=[{'key':original['model']}]):
            response = await self.client.post(f'/qwen-cn/messages/{mid}/regenerate',
                                              json={'request_key':'racing-removal'})
            self.assertEqual(response.status, 202)
            failed = await self.wait_done(mid)
        self.assertEqual(failed['status'], 'failed')
        self.assertEqual(failed['answer'], original['answer'])
        self.assertEqual(failed['kind'], 'chat')
        self.assertEqual(len(self.payloads), 1)

    async def test_unavailable_picker_preserves_draft_and_allows_local_commands(self):
        from memory_store import MemoryStore
        self.backend.MEMORY = MemoryStore(self.backend.DB)
        self.addCleanup(delattr, self.backend, 'MEMORY')
        chat = await self.create()
        draft = {'prompt':'Synthetic question', 'mode':'auto', 'model':'retired'}
        self.backend.STORE.patch(chat['id'], chat['draft_version'], draft=draft)
        response = await self.client.post(f"/qwen-cn/chats/{chat['id']}/send", json={
            **draft, 'request_key':'blocked-unavailable', 'model_unavailable':True})
        self.assertEqual(response.status, 409)
        saved = self.backend.STORE.chat(chat['id'])
        self.assertEqual(saved['draft'], draft)
        self.assertFalse(saved['messages'])
        mid = await self.send_chat(chat, 'local-remember', prompt='记住：合成测试。',
                                   model='retired', model_unavailable=True)
        self.assertEqual((await self.wait_done(mid))['status'], 'completed')
        with patch.object(self.lm, 'chat_catalog', side_effect=AssertionError('Local command requested a model')):
            response = await self.client.post(f'/qwen-cn/messages/{mid}/regenerate',
                                              json={'request_key':'local-remember-retry'})
            self.assertEqual(response.status, 202)
            self.assertEqual((await self.wait_done(mid))['status'], 'completed')
        self.assertFalse(self.payloads)

    async def test_split_thinking_keeps_literal_tags_and_handles_null_final_delta(self):
        chat = await self.create()
        literal = 'Example: `<think>text</think>`'
        self.chunks = [{'delta':{'content':part}} for part in [' \n<thi','nk>notes</th','ink>\n',literal]]
        self.chunks.append({'delta':None, 'finish_reason':'stop'})
        done = await self.wait_done(await self.send_chat(chat, 'split-thinking'))
        self.assertEqual(done['status'], 'completed')
        self.assertEqual(done['answer'], literal)
        self.assertEqual(done['reasoning'], 'notes')

    async def test_thinking_is_separate_during_stream_and_after_stop(self):
        chat = await self.create()
        self.chunks = [{'delta':{'content':'<think>notes'}}] + [{'delta':{'content':'x'}}]*100
        mid = await self.send_chat(chat, 'cancel-thinking')
        for _ in range(100):
            current = self.backend.STORE.message(mid)
            if current['answer'] or current['reasoning']: break
            await asyncio.sleep(.02)
        await self.client.post(f'/qwen-cn/messages/{mid}/stop', json={})
        done = await self.wait_done(mid)
        self.assertEqual(done['status'], 'stopped')
        for snapshot in [current, done]:
            self.assertEqual(snapshot['answer'], '')
            self.assertTrue(snapshot['reasoning'].startswith('notes'))
        self.assertEqual(len(self.lm.history_messages([done], 'system', 512)), 1)

    async def test_reasoning_without_answer_is_not_a_success(self):
        chat = await self.create()
        for index, (field, text) in enumerate([('content','<think>notes'), ('reasoning','notes'),
                                                ('reasoning_content','notes'), ('content','<think>notes</think><thi')]):
            self.chunks = [{'delta':{field:text},'finish_reason':'length'}]
            done = await self.wait_done(await self.send_chat(chat, f'length-{index}'))
            self.assertEqual(done['status'], 'failed')
            self.assertEqual((done['answer'], done['reasoning']), ('', 'notes'))
            self.assertIn('回答长度', done['error'])

    async def test_invalid_auto_decision_cannot_start_an_image_job(self):
        chat = await self.create()
        for index, decision in enumerate([None, 'not JSON', '{"action":"image","use_previous_image":"false"}',
                                         '{"action":"image","use_previous_image":false,"other":42}']):
            self.decision = decision
            done = await self.wait_done(await self.send_chat(chat, f'bad-decision-{index}', mode='auto'))
            self.assertEqual((done['kind'], done['status']), ('chat', 'completed'))
        self.assertFalse(self.submitted)

    async def test_completed_is_published_after_async_session_cleanup(self):
        closing, release = asyncio.Event(), asyncio.Event()
        original = self.lm.aiohttp.ClientSession
        class DelayedExit:
            def __init__(self): self.session = original()
            async def __aenter__(self): return await self.session.__aenter__()
            async def __aexit__(self, *args):
                await self.session.__aexit__(*args)
                closing.set()
                await release.wait()
        chat = await self.create()
        url = '/qwen-cn/chats/'+chat['id']+'/send'
        with patch.object(self.lm.aiohttp, 'ClientSession', DelayedExit):
            response = await self.client.post(url, json={'prompt':'First answer','mode':'chat','request_key':'delayed-session-exit'})
            self.assertEqual(response.status,202)
            message = await response.json()
            try:
                await asyncio.wait_for(closing.wait(),3)
                self.assertEqual(self.backend.STORE.message(message['id'])['status'],'running')
            finally:
                release.set()
            done = await self.wait_done(message['id'])
            self.assertEqual(done['status'],'completed')
        # A terminal response must not race the previous owner's async cleanup.
        next_response = await self.client.post(url, json={'prompt':'Immediate next answer','mode':'chat','request_key':'after-session-exit'})
        self.assertEqual(next_response.status,202,await next_response.text())
        await self.wait_done((await next_response.json())['id'])

    async def test_stream_persistence_context_idempotence_and_options(self):
        c=await self.create();url='/qwen-cn/chats/'+c['id']+'/send'
        payload={'prompt':'你好，小林','mode':'auto','request_key':'unified-stream-1','temperature':1.2,'max_tokens':512,'thinking':'off'}
        response=await self.client.post(url,json=payload);self.assertEqual(response.status,202);m=await response.json()
        retry=await self.client.post(url,json=payload);self.assertEqual(retry.status,200)
        self.assertEqual((await retry.json())['id'],m['id'])
        done=await self.wait_done(m['id']);self.assertEqual(done['answer'],'你好，小林。');self.assertEqual(done['status'],'completed')
        reopened=fixtures.storemod.Store(self.backend.DB);self.assertEqual(reopened.message(m['id'])['answer'],'你好，小林。')
        self.assertEqual(reopened.chat(c['id'])['draft']['temperature'],1.2)
        payload.update(prompt='我的名字？',mode='chat',request_key='unified-stream-2')
        m2=await (await self.client.post(url,json=payload)).json();await self.wait_done(m2['id'])
        body=self.payloads[-1];self.assertEqual(body['temperature'],1.2);self.assertEqual(body['max_tokens'],512)
        self.assertIn({'role':'assistant','content':'你好，小林。'},body['messages'])
        events=await self.client.get('/qwen-cn/messages/'+m2['id']+'/events');self.assertIn('你好，小林。',await events.text())
        bad=await self.client.post(url,json={**payload,'temperature':0});self.assertEqual(bad.status,409)
    async def test_regenerating_middle_turn_uses_original_history_and_fresh_timer(self):
        chat = await self.create()
        turns = []
        for i, prompt in enumerate(("Earlier note", "Middle question", "Later note")):
            response = await self.client.post(
                f"/qwen-cn/chats/{chat['id']}/send",
                json={"prompt": prompt, "mode": "chat", "request_key": f"history-turn-{i}"},
            )
            self.assertEqual(response.status, 202)
            message = await response.json()
            turns.append(await self.wait_done(message["id"]))

        # Simulate reopening yesterday's conversation, preserving its display order.
        with self.backend.STORE.connect() as db:
            db.execute("UPDATE messages SET created=created-86400 WHERE chat_id=?", (chat["id"],))
        middle = self.backend.STORE.message(turns[1]["id"])
        response = await self.client.post(
            f"/qwen-cn/messages/{middle['id']}/regenerate",
            json={"request_key": "middle-turn-retry"},
        )
        self.assertEqual(response.status, 202)
        result = await self.wait_done(middle["id"])
        self.assertEqual(result["status"], "completed")
        prompts = [m["content"] for m in self.payloads[-1]["messages"] if m["role"] == "user"]
        with self.subTest("history"):
            self.assertEqual(prompts[:-1], ["Earlier note"])
            self.assertIn("Middle question", prompts[-1])
        with self.subTest("clock"):
            self.assertEqual(result["created"], middle["created"])
            self.assertLess(result["seconds"], 60)
            self.assertAlmostEqual(result["finished"] - result["attempt_started"], result["seconds"], places=2)
        self.assertEqual(self.backend.STORE.message(turns[2]["id"])["attempt"], 1)

    async def test_stop_retains_partial_answer(self):
        self.long=True;c=await self.create()
        m=await (await self.client.post('/qwen-cn/chats/'+c['id']+'/send',json={'prompt':'继续说','mode':'chat','request_key':'stop-stream-test'})).json()
        await asyncio.sleep(.25)
        r=await self.client.post('/qwen-cn/messages/'+m['id']+'/stop',json={});self.assertEqual(r.status,200)
        done=await self.wait_done(m['id']);self.assertEqual(done['status'],'stopped');self.assertTrue(done['answer']);self.assertEqual(self.backend.STORE.active(),[])
    async def test_image_route_and_settings_do_not_require_chat(self):
        c=await self.create();self.done=True
        payload={'prompt':'帮我画一张橘猫','mode':'auto','quality':'15','seed':42,'cfg':2,'request_key':'image-route-test','model_unavailable':True}
        m=await (await self.client.post('/qwen-cn/chats/'+c['id']+'/send',json=payload)).json()
        done=await self.wait_done(m['id']);self.assertEqual(done['kind'],'image');self.assertEqual(done['status'],'completed')
        graph=self.submitted[0]['prompt'];self.assertEqual(graph['458']['inputs']['cfg'],2);self.assertEqual(graph['458']['inputs']['seed'],42)
        self.assertEqual(self.payloads,[])
    async def test_validation_origin_models_and_negative_intent(self):
        c=await self.create();url='/qwen-cn/chats/'+c['id']+'/send'
        for extra in [{'temperature':float('nan')},{'mode':'unknown'},{'reference':{'filename':'../private','type':'input'}},{'seed':-20}]:
            r=await self.client.post(url,json={'prompt':'test','request_key':'invalid-turn',**extra});self.assertEqual(r.status,400)
        r=await self.client.post(url,json={'prompt':'test','request_key':'evil-origin'},headers={'Origin':'https://evil.example'});self.assertEqual(r.status,403)
        catalog=await (await self.client.get('/qwen-cn/models')).json();self.assertEqual(len(catalog['models']),1)
        self.assertEqual(self.lm.direct_intent('不要画图，解释一下怎么生成图片','auto',True),'chat')
        self.assertIsNone(self.lm.direct_intent('如何生成图片？','auto',False))
        self.assertIsNone(self.lm.direct_intent('把背景换成蓝色','auto',True))
        self.assertEqual(self.lm.direct_intent('画图模型哪个好','auto',True),'chat')
        self.assertIsNone(self.lm.direct_intent('把刚才的话翻译成英文','auto',True))

    async def test_stop_during_image_submission_keeps_recoverable_record(self):
        started=asyncio.Event()
        previous=self.backend.comfy
        async def delayed(session,path,payload=None):
            if path=='/prompt':
                started.set()
                await asyncio.Event().wait()
            return await previous(session,path,payload)
        self.backend.comfy=delayed
        c=await self.create()
        m=await (await self.client.post('/qwen-cn/chats/'+c['id']+'/send',json={'prompt':'画一张猫','mode':'image','request_key':'stop-while-queueing'})).json()
        await asyncio.wait_for(started.wait(),2)
        r=await self.client.post('/qwen-cn/messages/'+m['id']+'/stop',json={})
        self.assertEqual(r.status,200)
        saved=self.backend.STORE.message(m['id'])
        self.assertEqual(saved['kind'],'image')
        self.assertEqual(saved['status'],'submitting')
        self.assertEqual(saved['phase'],'正在停止')
