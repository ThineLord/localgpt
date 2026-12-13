// Only the catalog is intercepted. Drafts and sends go through the demo API.
const assert = require('node:assert/strict');

module.exports = async page => {
  const base = process.env.LOCALGPT_TEST_BASE + '/qwen-cn/';
  assert.equal((await (await page.request.get(base + 'health')).json()).demo, true);
  const title = 'Synthetic saved model';
  const draft = {mode: 'chat', model: 'retired-draft', prompt: 'Continue this draft'};
  const created = await page.request.post(base + 'chats', {data: {title}});
  assert.ok(created.ok());
  const chat = await created.json();
  const saved = await page.request.patch(base + 'chats/' + chat.id, {
    data: {version: chat.draft_version, draft},
  });
  assert.ok(saved.ok());

  // Deliberately put the default second, after a smaller model.
  const preferred = 'synthetic/default';
  const alternate = 'synthetic/small';
  const models = [alternate, preferred].map((key, i) => ({
    key, type: 'llm', display_name: key, size_bytes: (i + 1) * 1024 ** 3,
    loaded_instances: [],
  }));
  let releaseCatalog;
  const pending = new Promise(resolve => { releaseCatalog = resolve; });
  let catalog = {online: true, default: preferred, models};
  await page.route(base + 'models', async route => {
    await pending;
    await route.fulfill({json: catalog});
  });
  await page.evaluate(() => {
    localStorage.setItem('qwen-studio-sidebar', 'open');
    localStorage.setItem('hanzagent-options', JSON.stringify({mode: 'chat', model: 'retired-pref'}));
  });
  await page.reload();
  const model = page.locator('#chatModel');
  const trigger = page.locator('#modelMenuTrigger');
  const item = key => page.locator('#modelMenu [data-kind="model"][data-value="' + key + '"]');
  const prompt = page.locator('#prompt');
  await page.waitForFunction(() => typeof appReady !== 'undefined' && appReady);
  await prompt.fill('Early autosave');
  await page.waitForFunction(() => current?.draft.prompt === 'Early autosave' && !saving);
  const early = await (await page.request.get(base + 'chats/' + await page.evaluate(() => current.id))).json();
  assert.equal(early.draft.model, undefined, 'autosave must not pin an unverified preference');
  await trigger.click();
  releaseCatalog();
  await item(preferred).waitFor();
  assert.equal(await item('retired-pref').count(), 0, 'open menu should reflect the new catalog');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.locator('#chatModel option[value="' + preferred + '"]').waitFor({state: 'attached'});
  assert.equal(await prompt.inputValue(), 'Early autosave');
  assert.equal(await model.inputValue(), preferred, 'stale preference should use the catalog default');

  async function send(expectedModel, text) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().startsWith(base + 'chats/') && r.url().endsWith('/send')),
      prompt.press('Enter'),
    ]);
    assert.ok(response.ok());
    const payload = response.request().postDataJSON();
    assert.equal(payload.model, expectedModel);
    assert.equal(payload.prompt, text);
    const message = await response.json();
    await page.waitForFunction(id => !busy && !submitting && !document.getElementById('refreshModels').disabled &&
      current?.messages.some(m => m.id === id && m.status === 'completed'), message.id);
    return message.chat_id;
  }

  await prompt.fill('Saved with the current default');
  await page.waitForFunction(key => current?.draft.model === key && !saving, preferred);
  catalog = {online:true, default:alternate, models:[models[0]]};
  await page.evaluate(() => loadModels());
  assert.equal(await model.inputValue(), preferred, 'refresh must not retarget a saved draft');
  await trigger.click();
  assert.ok(await item(preferred).isDisabled());
  await item(alternate).click();
  catalog = {online:true, default:preferred, models};
  await page.evaluate(() => loadModels());
  assert.equal(await model.inputValue(), alternate);
  await prompt.fill('Leave this draft behind');
  await page.locator('#newChat').click();
  await page.waitForFunction(() => !creatingChat && !document.getElementById('prompt').value);
  assert.equal(await model.inputValue(), alternate, 'new chats should remember the selection immediately');
  await prompt.fill('New conversation');
  assert.notEqual(await send(alternate, 'New conversation'), chat.id);

  await page.getByRole('button', {name: title, exact: true}).click();
  await page.waitForFunction(id => current?.id === id, chat.id);
  assert.equal(await prompt.inputValue(), draft.prompt);
  await prompt.press('Enter');
  await page.waitForFunction(() => !submitting && document.getElementById('status').textContent.includes('不可用'));
  assert.equal(await prompt.inputValue(), draft.prompt);
  const unchanged = await (await page.request.get(base + 'chats/' + chat.id)).json();
  assert.equal(unchanged.messages.length, 0);
  assert.equal(unchanged.draft.prompt, draft.prompt);
  await trigger.click();
  const retired = item(draft.model);
  assert.match(await retired.innerText(), /不可用|unavailable/i);
  assert.ok(await retired.isDisabled());
  await item(preferred).click();
  assert.equal(await send(preferred, draft.prompt), chat.id);

  // The local server can start outside the browser after an offline startup.
  await trigger.click();
  await item(alternate).click();
  await page.locator('#newChat').click();
  await page.waitForFunction(() => !creatingChat && !current);
  catalog = {online:false, models:[]};
  await page.reload();
  await page.waitForFunction(() => typeof appReady !== 'undefined' && appReady &&
    !document.getElementById('connectLM').hidden);
  catalog = {online:true, default:preferred, models};
  await prompt.fill('Resumed service');
  await send(alternate, 'Resumed service');
  return {delayedCatalog:true, catalogDefault:true, newChatPreference:true, savedDraftReselection:true, reconnected:true};
};
