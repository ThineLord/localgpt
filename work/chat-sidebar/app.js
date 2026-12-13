"use strict";
let modelCatalog = [],
  liveEvents = null,
  liveMessageId = null,
  submitting = false;
let navigationVersion = 0,
  navigationFlight = 0,
  onNavigationIdle = null,
  creatingChat = false,
  galleryPending = false,
  composerEpoch = 0;
const navigationIdleWaiters = [];
function beginNavigation() {
  navigationFlight++;
  return ++navigationVersion;
}
function endNavigation() {
  if (navigationFlight > 0) navigationFlight--;
  if (navigationFlight !== 0) return;
  const waiting = navigationIdleWaiters.splice(0);
  try {
    if (onNavigationIdle) onNavigationIdle();
  } finally {
    for (const resolve of waiting) resolve();
  }
}
// Upload completion that would create or patch a chat must not run until the
// open already in flight lands or fails. The failure status is recorded after
// this flight reaches zero, so wait one turn before deciding.
function whenForegroundNavigationSettles() {
  if (navigationFlight === 0) return Promise.resolve();
  return (async () => {
    while (navigationFlight > 0) {
      await new Promise((resolve) => navigationIdleWaiters.push(resolve));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  })();
}
function noteComposerLanded() {
  composerEpoch++;
}
let preferences = {};
try {
  preferences = JSON.parse(localStorage.getItem("hanzagent-options") || "{}");
} catch {}
const optionDefaults = {
  mode: "auto",
  model: "qwen3-8b",
  thinking: "off",
  temperature: 0.7,
  max_tokens: 2048,
  cfg: 1,
  seed: null,
  ...preferences,
};
// Draft comparison uses the stable page defaults. User choices for new chats
// and the model pinned by the current draft have separate lifetimes.
let preferredModel = optionDefaults.model,
  draftModel = null,
  catalogOnline = null,
  catalogDefault = null,
  modelRefresh = null;
const $ = (id) => document.getElementById(id);
let view = "chat",
  trashItems = [],
  galleryItems = [],
  galleryTotal = 0,
  galleryNext = null,
  galleryQuery = "",
  gallerySelection = null,
  galleryLoading = false,
  gallerySignature = "",
  lastDeleted = null,
  trashSignature = "";
let activeProjectId = null;
let language = "zh";
try {
  language =
    localStorage.getItem("qwen-studio-language") === "en" ? "en" : "zh";
} catch {}
let current = null,
  chats = [],
  reference = null,
  referenceLabel = "参考图片",
  records = [],
  busy = false,
  uploading = false,
  activeId = null,
  runStart = 0,
  elapsedTimer = null;
let dirty = false,
  saveTimer = null,
  saving = null,
  conflict = null,
  baseDraft = {},
  lastMessageSignature = "",
  lastSidebarSignature = "",
  lastStatus = "",
  lastError = false,
  phaseState = null,
  connectionLabel = "连接中",
  refreshing = false,
  saveLabel = "";
const STOP_WAITING = "已请求停止，正在等待当前计算结束…";
let stopFeedback = null;
const EN = {
  对话操作: "Chat actions",
  画室: "Studio",
  连接中: "Connecting",
  本地已连接: "Connected locally",
  本地连接已断开: "Disconnected",
  服务未连接: "Offline",
  外观主题: "Appearance",
  白天模式: "Light mode",
  黑夜模式: "Dark mode",
  跟随系统: "Follow system",
  切换语言: "Switch language",
  当前图片: "Current image",
  历史图片: "Image history",
  当前参考图片: "Current reference image",
  参考图片: "Reference image",
  移除参考图: "Remove reference",
  "描述 / 修改要求": "Prompt / edit instructions",
  "描述想生成的画面…": "Describe what you want to create…",
  "描述你想修改的地方…": "Describe what you want to change…",
  描述你想看到的画面: "Describe a picture you have in mind",
  上传参考图: "Upload image",
  图片设置: "Image settings",
  尺寸与质量: "Size and quality",
  设置: "Settings",
  画面比例: "Aspect ratio",
  图片尺寸: "Image size",
  "1:1 · 方形": "1:1 · Square",
  "5:3 · 横向": "5:3 · Landscape",
  "3:5 · 竖向": "3:5 · Portrait",
  生成质量: "Quality",
  图片质量: "Image quality",
  标准: "Standard",
  快速: "Quick",
  生成图片: "Generate",
  生成修改结果: "Apply edit",
  停止: "Stop",
  准备生成: "Preparing",
  图片生成进度: "Generation progress",
  正在准备: "Preparing",
  "采样已完成，正在显影": "Sampling complete · decoding",
  正在写入本地磁盘: "Saving to your Mac",
  首次加载可能需要一些时间: "Loading may take a moment",
  继续修改: "Edit",
  保存: "Save",
  保存图片: "Save image",
  查看原图: "View original",
  等待灵感: "Ready to create",
  图片编辑: "Image edit",
  文字生成: "Text to image",
  继续编辑这张图片: "Editing this image",
  "参考图片最大为 20 MB。": "Reference images must be under 20 MB.",
  "请选择 PNG、JPEG 或 WebP 图片。": "Choose a PNG, JPEG or WebP image.",
  读取参考图片: "Reading reference image",
  "已删除对话的未发送草稿": "Unsent draft from a deleted chat",
  "查看草稿参考图": "View draft reference image",
  "清除此草稿副本": "Dismiss this draft copy",
  上传的参考图片: "Uploaded reference image",
  "参考图已就绪，请输入修改要求。": "Image ready. Describe your changes.",
  "已离开选择图片时的对话，参考图没有加入当前草稿。":
    "You left the chat where this image was selected. It was not added to the current draft.",
  正在绘制: "Generating",
  正在生成: "Generating",
  加载文本编码器: "Loading text encoder",
  理解图片与修改要求: "Reading image and instructions",
  理解中文描述: "Reading your prompt",
  加载图像模型: "Loading image model",
  绘制图片: "Generating image",
  解码图片: "Decoding image",
  处理图片: "Processing image",
  "系统资源紧张，已安全请求停止。请关闭其他大型应用或释放磁盘空间后重试。":
    "Stopped safely due to resource pressure. Close large apps or free some disk space before trying again.",
  "生成未完成，请重新尝试。": "Generation did not finish. Please try again.",
  "推理完成，但没有返回图片。":
    "Generation finished without returning an image.",
  准备图片编辑: "Preparing image edit",
  准备文生图: "Preparing generation",
  "磁盘空间不足，请至少保留 2 GB 可用空间。":
    "Keep at least 2 GB of free disk space to generate.",
  "ComfyUI 正在执行其他任务，请等当前任务完成。":
    "ComfyUI is busy. Wait for the current task to finish.",
  "已请求停止，正在等待当前计算结束…":
    "Stop requested. Waiting for the current operation…",
};
Object.assign(EN, {
  打开侧边栏: "Open sidebar",
  收起侧边栏: "Close sidebar",
  新对话: "New chat",
  聊天记录: "Chats",
  本地数据库: "Local database",
  既有作品: "Previous work",
  重命名对话: "Rename chat",
  对话名称: "Chat title",
  取消: "Cancel",
  确认: "Save",
  对话: "Conversation",
  描述已保存: "Prompt saved",
  生成中: "Generating",
  生成失败: "Generation failed",
  草稿已保存: "Draft saved",
  "正在保存…": "Saving…",
  另一个对话正在生成图片: "Another chat is generating an image",
  "其他页面已更新此草稿。你的输入仍保留，请选择要使用的版本。":
    "This draft changed in another tab. Your text is still here. Choose which version to keep.",
  保留当前输入: "Keep my draft",
  使用已保存草稿: "Use saved draft",
  "对话已在其他页面更新，请刷新后重试。":
    "This conversation changed in another tab. Refresh and try again.",
  "请求已保存，正在核对生成状态，请稍后查看此对话。":
    "Your request was saved. Checking its status. Return to this chat shortly.",
  "生成已中断，描述已保存，请重试。":
    "Generation was interrupted. Your prompt is saved; you can retry.",
  "生成已停止，描述已保存。": "Generation stopped. Your prompt is saved.",
  重新编辑: "Edit prompt",
  "数据库连接失败，请检查本地服务。":
    "Cannot reach the database. Check the local service.",
  正在保存到本地数据库: "Saving to the local database",
  "无法保存草稿，请稍后重试。": "Could not save the draft. Please try again.",
});
Object.assign(EN, {
  图库: "Gallery",
  回收站: "Trash",
  搜索图片: "Search images",
  暂无图片: "No images yet",
  暂无已删除对话: "Trash is empty",
  图片回收站: "Trashed images",
  "恢复只影响图库显示；永久删除会移除选定图片的聊天引用和原文件。其他引用会阻止删除。":
    "Restore only changes what the gallery shows. Permanent delete removes that image’s chat references and the original file. Other references block deletion.",
  删除对话: "Delete chat",
  恢复对话: "Restore chat",
  撤销: "Undo",
  关闭: "Close",
  打开对话: "Open chat",
  加载更多: "Load more",
  "对话已移入回收站，图片仍保留在图库。":
    "Chat moved to Trash. Images remain in Gallery.",
  "此对话正在生成图片，请先停止或等待完成。":
    "This chat is generating. Stop it or wait until it finishes.",
  "对话已删除，请先在回收站恢复。":
    "This chat was deleted. Restore it from Trash first.",
  收起侧边栏: "Collapse sidebar",
  展开侧边栏: "Expand sidebar",
  此对话已移入回收站: "This chat is in Trash",
  图片未删除: "Images are kept",
  对话已恢复: "Chat restored",
  已删除: "Deleted",
  删除对话后仍可在回收站恢复: "Deleted chats can be restored from Trash",
  没有匹配的图片: "No matching images",
});
Object.assign(EN, {
  "聊点什么，或画点什么": "Let’s talk. Or create something.",
  "发消息，或说「帮我画一张…」": "Message, or say “draw me…”",
  发送: "Send",
  自动: "Auto",
  聊天: "Chat",
  生图: "Image",
  对话模型: "Chat model",
  刷新模型: "Refresh models",
  "连接 LM Studio": "Connect LM Studio",
  创造性: "Creativity",
  回答长度: "Response length",
  "简短 · 512": "Short · 512",
  "标准 · 2048": "Standard · 2048",
  "详细 · 4096": "Long · 4096",
  思考模式: "Thinking",
  快速回答: "Quick response",
  深入思考: "Think deeper",
  提示词强度: "Prompt guidance",
  随机种子: "Seed",
  随机: "Random",
  本地对话与生图: "Local chat & images",
  复制: "Copy",
  已复制: "Copied",
  重新生成: "Regenerate",
  编辑后重发: "Edit & resend",
  思考过程: "Reasoning",
  已停止: "Stopped",
  正在停止: "Stopping",
  已请求停止: "Stop requested",
  正在回答: "Responding",
  正在思考: "Thinking",
  加载对话模型: "Loading chat model",
  理解你的请求: "Understanding your request",
  准备图片生成: "Preparing image generation",
  达到回答长度上限: "Response length limit reached",
  模型离线: "Models offline",
  不可用: "unavailable",
  暂无对话模型: "No chat models available",
  "所选模型不可用，请刷新模型列表或选择其他模型。":
    "The selected model is unavailable. Refresh the model list or choose another model.",
  "原模型已不可用，已保留原回答。请点击「编辑后重发」并选择其他模型。":
    "The original model is unavailable. Your answer was kept. Choose Edit & resend and select another model.",
  "无法检查原模型，已保留原回答。请检查 LM Studio 后重试。":
    "Could not check the original model. Your answer was kept. Check LM Studio and try again.",
  "模型仅返回了思考过程，请增加回答长度或切换模型后重试。":
    "The model returned only reasoning. Increase the response length or switch models and try again.",
  "模型没有返回内容，请重试。": "The model returned no content. Try again.",
  "请在 LocalGPT 工作区重试记忆操作。": "Retry the memory action in the LocalGPT workspace.",
  "未找到所选对话模型，请刷新模型列表。": "Chat model not found. Refresh the model list.",
  "本地模型正在处理其他任务，请等当前任务完成。":
    "A local model is busy. Please wait.",
  "此对话正在生成内容，请先停止或等待完成。":
    "This chat is generating. Stop it or wait until it finishes.",
  生成与对话设置: "Chat & image settings",
  对话内容: "Conversation",
  图像模型: "Image model",
  "Enter 发送 · Shift+Enter 换行": "Enter to send · Shift+Enter for newline",
  模型不支持思考开关: "This model has no thinking switch",
  仅用于生图编辑: "Used for image editing",
});
Object.assign(EN, {
  交互模式: "Interaction mode",
  你的本地创作空间: "YOUR LOCAL CREATIVE SPACE",
  "聊点什么，": "A little conversation.",
  "或画点什么。": "A little imagination.",
  "整理想法，解答问题，把灵感变成画面。":
    "Make sense of ideas. Find answers. Create something new.",
  开始创作: "Start creating",
  一起理清思路: "Think it through",
  把灵感画出来: "Create an image",
  跳到输入框: "Skip to composer",
  "回到最新消息 ↓": "Latest message ↓",
  图片预览: "Image preview",
  任务进度: "Task progress",
  请输入对话名称: "Enter a chat title",
  "正在加载…": "Loading…",
  "加载失败，请重试。": "Could not load. Please try again.",
  本地模型: "Local models",
  "刷新中…": "Refreshing…",
  "复制失败，请选择文本后复制。": "Copy failed. Select the text and copy it.",
  另一个对话正在生成内容: "Another chat is generating content",
  输入消息后发送: "Write a message to send",
  "正在提交…": "Submitting…",
});
Object.assign(EN, {
  设置: "Settings",
  外观与语言: "Appearance & language",
  个人与数据: "Personal & data",
  全局记忆: "Personal memory",
  "跨对话保留你的偏好与背景，仅存储在本机。你可以随时修改或删除。":
    "Your preferences and background, shared across chats and stored only on this computer. Edit or delete them anytime.",
  使用全局记忆: "Use personal memory",
  记住明确表达的个人信息与偏好:
    "Remember explicit personal facts and preferences",
  "只记录明确陈述或「记住：…」，不猜测，不分析旧对话。关闭记忆后停止记录与引用。":
    "Only explicit statements or ‘Remember…’. No guessing or mining older chats. Turning memory off stops saving and recall.",
  添加或修改记忆: "Add or edit a memory",
  记忆类别: "Memory category",
  偏好: "Preference",
  个人背景: "Background",
  项目: "Project",
  其他: "Other",
  取消编辑: "Cancel edit",
  清空所有记忆: "Clear all memories",
  "例如：我偏好简洁的中文回答。":
    "For example: I prefer concise answers in English.",
  确认删除: "Delete",
  删除图片: "Delete image",
  永久删除: "Delete permanently",
  已删除对话: "Deleted conversation",
  已保留的图片: "Retained image",
  图片已从图库删除: "Image removed from gallery",
  已停止: "Stopped",
  记为全局记忆: "Save as personal memory",
  回到最新消息: "Latest message",
  个人资料:"Profile", 更换头像:"Change avatar", 头像预览:"Avatar preview", 上传图片:"Upload image", 恢复默认头像:"Reset avatar", "头像仅保存在本机，不会上传到外部服务。":"Your avatar stays on this device. It is never uploaded to external services.", "PNG、JPEG 或 WebP，最大 5 MB。":"PNG, JPEG or WebP, up to 5 MB.",
  "LocalGPT · 本机数据":"LocalGPT · Local data", 主页:"Home", 本地用户:"Local user", 用户菜单:"User menu", 固定侧边栏:"Pin sidebar", 已固定:"Pinned", 最近:"Recent", 固定对话:"Pin chat", 取消固定:"Unpin chat", 数据库暂不可用:"Database unavailable", 刷新失败:"Refresh failed", "连接失败 · 重试":"Connection failed · Retry", "关于 LocalGPT":"About LocalGPT", "仅在此设备":"On this device",
  "Enter 发送，Shift+Enter 换行":"Enter to send, Shift+Enter for newline",
  通用: "General", 外观: "Appearance", 个人: "Personal", 视觉样式: "Visual style",
  记忆: "Memory", 外观模式: "Mode",
  动态壁纸: "Dynamic wallpaper", 无壁纸: "Off", 黑白灰: "Graphite",
  星月夜: "Starry Night", 睡莲: "Water Lilies", 壁纸动效: "Wallpaper motion",
  暂停壁纸动效: "Pause wallpaper motion", 继续壁纸动效: "Resume wallpaper motion",
  模型与生成: "Models & generation", 连接状态: "Connection status", 界面语言: "Language",
  返回对话: "Back to chat", 打开设置导航: "Open settings navigation", 关闭设置导航: "Close settings navigation",
  打开生成与对话参数: "Open generation and chat settings", 打开回收站: "Open trash",
  "温度、思考模式、图像尺寸等参数在输入框旁的生成面板中调整。": "Adjust temperature, thinking and image size in the generation panel.",
});
function t(text) {
  return language === "en" ? EN[text] || text : text;
}
function translate(text) {
  if (language !== "en") return text;
  if (EN[text]) return EN[text];
  if (text.startsWith("生成失败："))
    return "Generation failed: " + translate(text.slice(5));
  return text;
}
const staticText = [],
  staticAttrs = [], capturedText = new WeakSet(), capturedAttrs = new WeakMap();
function captureLanguage(root = document.body) {
  const translationKey = text => EN[text] ? text : Object.keys(EN).find(key => EN[key] === text);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    if (n.parentElement.closest("script,style,.ambient")) continue;
    const key = translationKey(n.nodeValue.trim());
    if (key && !capturedText.has(n)) { staticText.push({ n, key }); capturedText.add(n); }
  }
  root
    .querySelectorAll("[aria-label],[title],[placeholder],[alt]")
    .forEach((el) => {
      for (const a of ["aria-label", "title", "placeholder", "alt"]) {
        const key = translationKey(el.getAttribute(a));
        const seen = capturedAttrs.get(el) || new Set();
        if (key && !seen.has(a)) { staticAttrs.push({ el, a, key }); seen.add(a); capturedAttrs.set(el, seen); }
      }
    });
}
function applyLanguage(next, persist = true) {
  language = next === "en" ? "en" : "zh";
  document.documentElement.lang = language === "en" ? "en" : "zh-CN";
  document.title = "LocalGPT";
  staticText.forEach(({ n, key }) => (n.nodeValue = t(key)));
  staticAttrs.forEach(({ el, a, key }) => el.setAttribute(a, t(key)));
  $("language").textContent = language === "en" ? "中" : "EN";
  $("language").setAttribute(
    "aria-label",
    language === "en" ? "切换到中文" : "Switch to English",
  );
  setConnection(connectionLabel);
  setReference(reference, referenceLabel, false);
  setStatus(lastStatus, lastError);
  setSave(saveLabel);
  const composerHint = $("composerKeyboardHint");
  if (composerHint) composerHint.textContent = t("Enter 发送，Shift+Enter 换行");
  if (phaseState) setPhase(...phaseState);
  renderSidebar(true);
  render(true);
  setChatTitle();
  syncSidebar();
  updateSendButton();
  if (lastDeleted)
    $("deleteNotice").textContent = t("对话已移入回收站，图片仍保留在图库。");
  if (view === "gallery") renderGallery(true);
  if (view === "trash") renderTrash(true);
  if (gallerySelection) renderGallerySelection();
  window.dispatchEvent(new Event("hanzlanguage"));
  renderModels();
  if (persist) {
    try {
      localStorage.setItem("qwen-studio-language", language);
    } catch {}
  }
}
function modelCountLabel(count) {
  const n = Number(count) || 0;
  return language === "en"
    ? n + " " + (n === 1 ? "model" : "models")
    : n + " 个模型";
}
function imageURL(i) {
  return (
    "/view?" +
    new URLSearchParams({
      filename: i.filename,
      subfolder: i.subfolder || "",
      type: i.type || "output",
    })
  );
}
function formatTime(s) {
  const n = Math.max(0, Math.floor(s));
  return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
}
function setStatus(text, error = false) {
  lastStatus = text;
  lastError = error;
  $("status").textContent = translate(text);
  $("status").classList.toggle("error", error);
  $("appStatus").textContent = translate(text);
  $("appStatus").hidden = !(error && view !== "chat");
}
function setSave(text) {
  saveLabel = text;
  $("saveState").textContent = t(text);
}
function setConnection(text) {
  connectionLabel = text;
  $("connection").textContent = t(text);
  $("connection").dataset.state = text === "本地已连接" ? "online" : "offline";
}
async function request(url, options = {}) {
  let r;
  try { r = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
    ...options,
  }); } catch (cause) {
    const e = Error("LocalGPT 本地服务未连接。请启动应用，然后重试；模型服务状态与数据库连接无关。");
    e.code = "service_offline"; e.cause = cause; throw e;
  }
  const txt = await r.text();
  let data;
  try {
    data = txt ? JSON.parse(txt) : {};
  } catch {
    data = { error: txt };
  }
  if (!r.ok) {
    const e = Error(
      typeof data.error === "string"
        ? data.error
        : data.error?.message || JSON.stringify(data.node_errors || data),
    );
    e.status = r.status;
    e.code = data.code || (r.status === 502 ? "upstream_unavailable" : "request_failed");
    throw e;
  }
  return data;
}
function json(method, body) {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}
function setPhase(label, value = null, max = null) {
  phaseState = [label, value, max];
  $("phase").textContent = t(label);
  const measured = Number.isFinite(value) && Number.isFinite(max) && max > 0;
  $("progress").classList.toggle("indeterminate", !measured);
  if (measured) {
    const p = Math.max(0, Math.min(100, Math.round((value / max) * 100)));
    $("progressBar").style.width = p + "%";
    $("progress").setAttribute("aria-valuenow", p);
    $("progress").setAttribute(
      "aria-valuetext",
      language === "en"
        ? `Sampling ${value}/${max}`
        : `采样 ${value}/${max} 步`,
    );
    $("stepDetail").textContent =
      language === "en"
        ? `Sampling ${value}/${max}`
        : `采样 ${value}/${max} 步`;
    $("percent").textContent = p + "%";
  } else {
    $("progress").removeAttribute("aria-valuenow");
    $("progress").setAttribute("aria-valuetext", t(label));
    $("stepDetail").textContent = "";
    $("percent").textContent = "";
  }
}
function focusComposerAfterTurn() {
  if (busy || submitting) return;
  const prompt = $("prompt");
  const form = $("form");
  if (!prompt || prompt.disabled || form.hidden) return;
  if (document.querySelector("dialog[open], :popover-open")) return;
  const active = document.activeElement;
  const idle =
    !active ||
    active === document.body ||
    active === document.documentElement ||
    active.id === "cancel" ||
    active.id === "generate";
  if (idle) prompt.focus({ preventScroll: true });
}
function setBusy(v) {
  if (busy === v) return;
  const finished = busy && !v;
  busy = v;
  document.body.classList.toggle("busy", v);
  [
    "generate",
    "upload",
    "size",
    "quality",
    "removeRef",
    "prompt",
    "mode",
    "chatModel",
    "thinking",
    "temperature",
    "maxTokens",
    "cfg",
    "seed",
  ].forEach((id) => ($(id).disabled = v));
  $("cancel").hidden = !v || uploading;
  $("generate").hidden = !$("cancel").hidden;
  $("cancel").disabled = !activeId;
  $("activity").hidden = !v;
  document.querySelectorAll(".edit-result").forEach((b) => (b.disabled = v));
  updateOptions();
  clearInterval(elapsedTimer);
  if (v) {
    setStatus("");
    $("elapsed").textContent = formatTime((Date.now() - runStart) / 1000);
    elapsedTimer = setInterval(() => {
      $("elapsed").textContent = formatTime((Date.now() - runStart) / 1000);
    }, 1000);
  } else {
    activeId = null;
    $("progressBar").style.width = "0%";
  }
  if (finished) queueMicrotask(focusComposerAfterTurn);
}
function setReference(i, title = "参考图片", save = true) {
  reference = i;
  referenceLabel = title;
  $("reference").hidden = !i;
  $("generateLabel").textContent = t("发送");
  $("prompt").placeholder = t(
    i ? "描述你想修改的地方…" : "发消息，或说「帮我画一张…」",
  );
  if (i) {
    $("referencePreview").src = imageURL(i);
    $("referenceTitle").textContent = t(title);
  }
  if (save) {
    if (i) {
      $("mode").value = "image";
      updateOptions();
    }
    scheduleSave();
  }
}
function draft() {
  return {
    prompt: $("prompt").value,
    reference,
    size: $("size").value,
    quality: $("quality").value,
    ...readOptions(),
  };
}
function normalized(d) {
  return {
    prompt: d?.prompt || "",
    reference: d?.reference || null,
    size: d?.size || "512,512",
    quality: String(d?.quality || "25"),
    ...Object.fromEntries(
      Object.keys(optionDefaults).map((k) => [k, d?.[k] ?? optionDefaults[k]]),
    ),
  };
}
function same(a, b) {
  return JSON.stringify(normalized(a)) === JSON.stringify(normalized(b));
}
function showDraft(d) {
  const n = normalized(d);
  $("prompt").value = n.prompt;
  $("size").value = n.size;
  $("quality").value = n.quality;
  setReference(n.reference, "参考图片", false);
  draftModel = d?.model || null;
  showOptions(n);
  resizePrompt();
  updateSendButton();
}
const transientDraftKey = "hanz-transient-draft";
function transientScope(id) {
  return id || null;
}
function sameTransientScope(record, chatId, projectId) {
  return !!record
    && transientScope(record.chatId) === transientScope(chatId)
    && transientScope(record.projectId) === transientScope(projectId);
}
function readTransientRecords() {
  const raw = sessionStorage.getItem(transientDraftKey);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  // One pending draft keeps the original single-record shape. Several chats
  // share this same key, including a new chat that does not have an id yet.
  if (Array.isArray(parsed?.records))
    return parsed.records.filter((record) => record && typeof record === "object");
  if (parsed && typeof parsed === "object" && ("chatId" in parsed || parsed.draft))
    return [parsed];
  return [];
}
function writeTransientRecords(records) {
  if (!records.length) {
    sessionStorage.removeItem(transientDraftKey);
    return;
  }
  const encode = (record) => {
    const stored = {
      chatId: transientScope(record.chatId),
      projectId: transientScope(record.projectId),
      baseDraft: record.baseDraft,
      draft: record.draft,
    };
    if (record.title) stored.title = record.title;
    if (record.awaitingChoice) stored.awaitingChoice = true;
    return stored;
  };
  sessionStorage.setItem(transientDraftKey, JSON.stringify(
    records.length === 1 ? encode(records[0]) : { records: records.map(encode) },
  ));
}
function stashTransientDraft(base = baseDraft, create = false, createdChatId = null) {
  try {
    const records = readTransientRecords();
    const chatId = current?.id || null;
    const project = activeProjectId || null;
    let index = records.findIndex((record) => sameTransientScope(record, chatId, project));
    // Only this POST's newly created chat may adopt the same-project record
    // that still has no chat id. An ordinary edit or save of a chat that
    // already has an id must leave that record alone, including when the
    // chat is not in conflict.
    if (index < 0 && createdChatId && chatId === createdChatId && !conflict)
      index = records.findIndex((record) => sameTransientScope(record, null, project) && !record.awaitingChoice);
    const pending = index >= 0 ? records[index] : null;
    // Keep a saved chat on demand after a failed write or before unloading.
    // Later edits update only the recovery copy for that chat and project.
    if (!pending && current && !create) return;
    const awaitingChoice = !!(conflict || pending?.awaitingChoice);
    const baseToStore = pending && awaitingChoice && pending.baseDraft ? pending.baseDraft : base;
    const next = {
      chatId,
      projectId: project,
      title: current?.title,
      baseDraft: normalized(baseToStore),
      draft: draft(),
      awaitingChoice,
    };
    if (index >= 0) records[index] = next;
    else records.push(next);
    writeTransientRecords(records);
    return true;
  } catch { return false; }
}
function clearTransientDraft(chatId = current?.id || null, projectId = activeProjectId) {
  try {
    const records = readTransientRecords();
    const next = records.filter((record) => !sameTransientScope(record, chatId, projectId));
    if (next.length === records.length) return;
    writeTransientRecords(next);
  } catch {}
}
// Keep an in-memory copy if browser storage is unavailable when a chat vanishes.
const volatileRemovedDrafts = new Map();
let removedDraftSignature = "";
function renderRemovedDrafts() {
  const list = $("removedDrafts");
  let pending = [];
  try { pending = readTransientRecords(); } catch {}
  const active = new Set(chats.map(chat => chat.id));
  const persisted = pending.filter(record => !volatileRemovedDrafts.has(record.chatId));
  const copies = [...persisted, ...volatileRemovedDrafts.values()].filter(
    record => record.chatId && record.chatId !== current?.id && record.draft && !active.has(record.chatId)
  );
  const signature = JSON.stringify([language, copies]);
  if (signature === removedDraftSignature) return;
  removedDraftSignature = signature;
  list.replaceChildren();
  list.hidden = !copies.length;
  for (const copy of copies) {
    const item = document.createElement("section");
    const title = document.createElement("strong");
    title.textContent = [t("已删除对话的未发送草稿"), copy.title].filter(Boolean).join(" · ");
    item.append(title);
    if (copy.draft.prompt) {
      const text = document.createElement("pre");
      text.textContent = copy.draft.prompt;
      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.textContent = t("复制");
      copyButton.onclick = () => copyText(copy.draft.prompt, copyButton);
      item.append(text, copyButton);
    }
    if (copy.draft.reference) {
      const link = document.createElement("a");
      link.href = imageURL(copy.draft.reference);
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = t("查看草稿参考图");
      item.append(link);
    }
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.textContent = t("清除此草稿副本");
    dismiss.onclick = () => {
      clearTransientDraft(copy.chatId, copy.projectId);
      volatileRemovedDrafts.delete(copy.chatId);
      renderRemovedDrafts();
    };
    item.append(dismiss);
    list.append(item);
  }
}
window.addEventListener("hanzlanguage", () => { if (appReady) renderRemovedDrafts(); });
function restoreTransientDraft() {
  if (!["chat", "project"].includes(view)) return;
  let pending = null;
  try {
    pending = readTransientRecords().find((record) =>
      sameTransientScope(record, current?.id || null, activeProjectId));
  } catch { return; }
  if (!pending?.draft) return;
  if (current && same(current.draft, pending.draft)) {
    clearTransientDraft(current.id);
    return;
  }
  showDraft(pending.draft);
  const remoteDiffers = current && (!pending.baseDraft || !same(current.draft, pending.baseDraft));
  // Once a choice is waiting, do not save merely because the server text
  // matches the original base again.
  if (current && (pending.awaitingChoice || remoteDiffers)) {
    baseDraft = normalized(pending.baseDraft);
    dirty = true;
    conflict = current;
    $("draftConflict").hidden = false;
    setStatus("其他页面已更新此草稿。你的输入仍保留，请选择要使用的版本。", true);
    if (!pending.awaitingChoice) stashTransientDraft(pending.baseDraft || baseDraft);
    return;
  }
  scheduleSave();
}
function scheduleSave() {
  resizePrompt();
  updateSendButton();
  dirty = true;
  stashTransientDraft();
  setSave("正在保存…");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(
    () => saveDraft().catch((e) => setStatus(e.message, true)),
    450,
  );
}
async function saveDraft() {
  clearTimeout(saveTimer);
  if (saving) {
    await saving;
    if (dirty && !conflict) return saveDraft();
    return !dirty;
  }
  if (!dirty) return true;
  // An untouched new-chat page is transient. Materialize it only when saving
  // an edited draft, preserving the existing durable draft/conflict protocol.
  if (!current) {
    if (!$("prompt").value.trim() && !reference) {
      dirty = false;
      setSave("");
      clearTransientDraft(null);
      return true;
    }
    saving = request("/qwen-cn/chats", json("POST", {project_id: activeProjectId})).then(fresh => {
      current = fresh;
      baseDraft = normalized(fresh.draft);
      // Pass this POST's id so the claim is the creation result, not an
      // ordinary edit of a chat that already has an id.
      stashTransientDraft(baseDraft, false, fresh.id);
      window.ProjectWorkspace?.chatCreated(fresh, activeProjectId);
      if (view !== 'project') history.replaceState(null, "", "#chat=" + encodeURIComponent(fresh.id));
      setChatTitle();
    }).finally(() => { saving = null; });
    await saving;
    return saveDraft();
  }
  if (conflict) return false;
  const id = current.id,
    snapshot = draft(),
    oldBase = baseDraft;
  // From this save onwards the draft owns its verified model, just as it
  // would after reopening. Later edits during the PATCH still take priority.
  draftModel = snapshot.model || null;
  saving = (async () => {
    try {
      let fresh;
      try {
        fresh = await request(
          `/qwen-cn/chats/${id}`,
          json("PATCH", { version: current.draft_version, draft: snapshot }),
        );
      } catch (e) {
        if (e.status !== 409) throw e;
        const remote = await request(`/qwen-cn/chats/${id}`);
        if (!same(remote.draft, oldBase) && !same(remote.draft, snapshot)) {
          conflict = remote;
          stashTransientDraft(oldBase, true);
          $("draftConflict").hidden = false;
          setStatus(
            "其他页面已更新此草稿。你的输入仍保留，请选择要使用的版本。",
            true,
          );
          return false;
        }
        fresh = await request(
          `/qwen-cn/chats/${id}`,
          json("PATCH", { version: remote.draft_version, draft: snapshot }),
        );
      }
      if (current?.id === id) {
        current = fresh;
        baseDraft = normalized(fresh.draft);
        if (same(draft(), snapshot)) {
          dirty = false;
          clearTransientDraft(id);
        }
        setSave(dirty ? "正在保存…" : "草稿已保存");
      }
      return true;
    } catch (e) {
      if (current?.id === id && dirty) stashTransientDraft(oldBase, true);
      setSave("");
      setStatus("无法保存草稿，请稍后重试。", true);
      throw e;
    } finally {
      saving = null;
    }
  })();
  return saving;
}
async function resolveConflict(keep) {
  if (!conflict) return;
  const remote = conflict;
  conflict = null;
  current = remote;
  baseDraft = normalized(remote.draft);
  $("draftConflict").hidden = true;
  if (keep) {
    dirty = true;
    if (await saveDraft()) setStatus("");
  } else {
    dirty = false;
    clearTransientDraft();
    showDraft(remote.draft);
    setStatus("");
    setSave("草稿已保存");
  }
}
function setChatTitle() {
  $("chatTitle").textContent =
    view === "gallery"
      ? t("图库")
      : view === "trash"
        ? t("回收站")
        : current
          ? t(current.title)
          : t("新对话");
  document.title = view === 'chat' && !current ? 'LocalGPT' : $('chatTitle').textContent + ' · LocalGPT';
  $('chatTitle').hidden = view === 'chat' && !current;
  $('headerNewChat').hidden = view !== 'chat' || !(current?.messages?.length);
  $("renameChat").disabled = view !== "chat" || !current;
  $("deleteCurrent").hidden = view !== "chat" || !current;
  window.ProjectWorkspace?.syncHeading();
}
async function toggleChatPin(chat) {
  const next = !chat.pinned;
  await request(
    `/qwen-cn/chats/${chat.id}/pin`,
    json("PATCH", { pinned: next, pin_version: chat.pin_version ?? 0 }),
  );
  chats = await request("/qwen-cn/chats");
  renderSidebar(true);
}
function renderSidebar(force = false) {
  const signature =
    JSON.stringify(chats) + language + view + (current?.id || "") + (window.ProjectWorkspace?.signature() || '');
  if (!force && signature === lastSidebarSignature) return;
  lastSidebarSignature = signature;
  const list = $("chatList");
  const opened = list.querySelector(".chat-row-menu:popover-open");
  const menuState = opened && opened.contains(document.activeElement)
    ? { id: opened.id, index: [...opened.querySelectorAll("button")].indexOf(document.activeElement) }
    : null;
  list.replaceChildren();
  $("galleryNav").setAttribute("aria-current", String(view === "gallery"));
  $("trashNav").setAttribute("aria-current", String(view === "trash"));
  function appendChatRow(chat, target = list) {
    const row = document.createElement("div");
    row.className = "chat-row";
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chat-item";
    b.setAttribute(
      "aria-current",
      String(view === "chat" && chat.id === current?.id),
    );
    b.title = t(chat.title);
    const label = document.createElement("span");
    label.textContent = t(chat.title);
    b.append(label);
    if (chat.active) {
      const dot = document.createElement("span");
      dot.className = "chat-running";
      dot.setAttribute("aria-label", t("生成中"));
      b.append(dot);
    }
    b.onclick = () =>
      selectChat(chat.id).catch((e) => setStatus(e.message, true));
    const menuTrigger = document.createElement("button");
    menuTrigger.type = "button";
    menuTrigger.className = "chat-menu-trigger chrome-button";
    menuTrigger.innerHTML = icon("more");
    menuTrigger.setAttribute("aria-label", t("对话操作") + " · " + t(chat.title));
    menuTrigger.setAttribute("aria-haspopup", "menu");
    menuTrigger.setAttribute("aria-expanded", "false");
    const menu = document.createElement("div");
    menu.id = "chat-menu-" + chat.id;
    menu.className = "chat-row-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("popover", "auto");
    menuTrigger.setAttribute("aria-controls", menu.id);
    const rename = document.createElement("button");
    rename.type = "button";
    rename.setAttribute("role", "menuitem");
    rename.innerHTML = icon("edit") + "<span>" + t("重命名对话") + "</span>";
    rename.onclick = async () => {
      menu.hidePopover();
      try {
        await selectChat(chat.id);
        $("renameChat").click();
      } catch (e) {
        setStatus(e.message, true);
      }
    };
    const del = document.createElement("button");
    del.type = "button";
    del.className = "chat-delete danger-link";
    del.setAttribute("role", "menuitem");
    del.innerHTML = icon("trash") + "<span>" + t("删除对话") + "</span>";
    del.setAttribute("aria-label", t("删除对话") + " · " + t(chat.title));
    del.title = t("删除对话");
    del.disabled = !!chat.active;
    del.onclick = () => {
      menu.hidePopover();
      deleteChat(chat.id).catch((e) => setStatus(e.message, true));
    };
    const pin = document.createElement("button");
    pin.type = "button";
    pin.setAttribute("role", "menuitem");
    pin.innerHTML =
      icon(chat.pinned ? "unpin" : "pin") +
      "<span>" +
      t(chat.pinned ? "取消固定" : "固定对话") +
      "</span>";
    pin.onclick = () => {
      menu.hidePopover();
      toggleChatPin(chat).catch((e) => setStatus(e.message, true));
    };
    menu.append(rename, pin, del);
    window.ProjectWorkspace?.extendChatMenu(menu, chat);
    menuTrigger.onclick = () => {
      if (menu.matches(":popover-open")) {
        menu.hidePopover();
        menuTrigger.setAttribute("aria-expanded", "false");
        return;
      }
      menu.showPopover();
      menuTrigger.setAttribute("aria-expanded", "true");
      const origin = menuTrigger.getBoundingClientRect();
      const box = menu.getBoundingClientRect();
      menu.style.left = Math.max(8, Math.min(origin.right - box.width, innerWidth - box.width - 8)) + "px";
      menu.style.top = Math.max(8, Math.min(origin.bottom + 6, innerHeight - box.height - 8)) + "px";
      rename.focus();
    };
    menu.addEventListener("toggle", () => {
      menuTrigger.setAttribute("aria-expanded", String(menu.matches(":popover-open")));
    });
    menu.addEventListener("keydown", (e) => {
      const items = [...menu.querySelectorAll("button:not(:disabled)")];
      const index = items.indexOf(document.activeElement);
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 :
          (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items[next].focus();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        menu.hidePopover();
        menuTrigger.setAttribute("aria-expanded", "false");
        menuTrigger.focus();
      }
    });
    row.append(b, menuTrigger, menu);
    window.ProjectWorkspace?.makeDraggable(row, chat);
    target.append(row);
  }
  const pinned = chats.filter((c) => c.pinned);
  const recent = chats.filter((c) => !c.pinned && !window.ProjectWorkspace?.projectForChat(c.id));
  if (pinned.length) {
    const heading = document.createElement("div");
    heading.className = "sidebar-label";
    heading.textContent = t("已固定");
    list.append(heading);
    for (const chat of pinned) appendChatRow(chat);
  }
  window.ProjectWorkspace?.appendSidebar(list, appendChatRow);
  if (recent.length) {
    const heading = document.createElement("div");
    heading.className = "sidebar-label";
    heading.textContent = t("最近");
    list.append(heading);
    for (const chat of recent) appendChatRow(chat);
  }
  if (menuState) {
    const restored = document.getElementById(menuState.id);
    if (restored) {
      restored.parentElement.querySelector(".chat-menu-trigger").click();
      const selected = restored.querySelectorAll("button")[menuState.index];
      if (selected && !selected.disabled) selected.focus({ preventScroll: true });
    }
  }
}
function icon(name) {
  const paths = {
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6"/>',
    edit: '<path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14v6Z"/>',
    download: '<path d="M12 3v12m-4-4 4 4 4-4M5 16v5h14v-5"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    pin: '<path d="M9 3h6l-1 6 4 4v2H6v-2l4-4-1-6Z M12 15v7"/>',
    unpin: '<path d="M9 3h6l-1 6 4 4v2h-3 M12 15v7 M6 15v-2l2-2 M3 3l18 18"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    retry: '<path d="M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-2l2 3M4 16l2 3a7 7 0 0 0 12-2"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
}
function messageAction(button, name, label) {
  LocalMessageActions.configureAction(button, name, t(label));
}
function render(force = false) {
  if (view !== "chat") return;
  records = current?.messages || [];
  const signature =
    JSON.stringify(
      records.map((m) => [
        m.id,
        m.status,
        m.image,
        m.error,
        m.answer,
        m.reasoning,
        m.kind,
        m.phase,
        m.memory,
        m.image_deleted,
      ]),
    ) +
    language +
    (current?.id || "") + (activeProjectId || '');
  if (!force && signature === lastMessageSignature) return;
  lastMessageSignature = signature;
  const root = $("conversation"),
    canvas = $("chatScroll"),
    oldTop = canvas.scrollTop;
  const atBottom =
    canvas.scrollHeight - canvas.scrollTop - canvas.clientHeight < 100;
  const openReasoning = new Set(
    [...root.querySelectorAll(".entry")]
      .filter((e) => e.querySelector(".reasoning[open]"))
      .map((e) => e.dataset.messageId),
  );
  const oldEntries = new Map(
    [...root.children].map((el) => [el.dataset.messageId, el]),
  );
  let position = 0;
  $("intro").hidden = records.length > 0;
  $('headerNewChat').hidden = records.length === 0;
  $("history").hidden = true;
  for (const m of records) {
    const key = JSON.stringify(m) + language + (activeProjectId || '');
    const existing = oldEntries.get(m.id);
    oldEntries.delete(m.id);
    if (existing?.dataset.renderKey === key) {
      if (root.children[position] !== existing)
        root.insertBefore(existing, root.children[position] || null);
      position++;
      continue;
    }
    const entry = document.createElement("article");
    entry.dataset.renderKey = key;
    entry.className = "entry";
    entry.dataset.messageId = m.id;
    const userShell = document.createElement("div");
    userShell.className = "user-message-shell";
    const prompt = document.createElement("p");
    prompt.className = "user-message";
    prompt.textContent = m.prompt;
    userShell.append(prompt);
    if (
      (m.kind === "chat" || m.kind === "routing") &&
      !["submitting", "running"].includes(m.status)
    ) {
      const userActions = document.createElement("div");
      userActions.className = "message-actions";
      const userEdit = document.createElement("button");
      userEdit.type = "button";
      userEdit.className = "action edit-result";
      messageAction(userEdit, "edit", "编辑后重发");
      userEdit.disabled = busy;
      userEdit.onclick = () => {
        showDraft({ ...m.settings, prompt: m.prompt, reference: m.reference });
        scheduleSave();
        $("prompt").focus();
      };
      userActions.append(userEdit);
      userShell.append(userActions);
    }
    entry.append(userShell);
    if (m.status === "completed" || m.status === "stopped") {
      const remember = document.createElement("button");
      remember.type = "button";
      remember.className = "remember-message action";
      messageAction(remember, "memory", "记为全局记忆");
      remember.onclick = () => window.HanzFeatures?.remember(m);
      window.ProjectWorkspace?.prepareRemember(remember, m);
      let userActions = userShell.querySelector(".message-actions");
      if (!userActions) { userActions = document.createElement("div"); userActions.className = "message-actions"; userShell.append(userActions); }
      userActions.append(remember);
    }
    if (m.reference?.filename) {
      const ref = document.createElement("img");
      ref.className = "message-reference";
      ref.src = imageURL(m.reference);
      ref.alt = t("参考图片");
      entry.append(ref);
    }
    if (m.kind === "chat" || m.kind === "routing") {
      renderAnswer(entry, m);
    } else if (m.image) {
      const result = document.createElement("div");
      result.className = "result";
      const stage = document.createElement("div");
      stage.className = "image-stage";
      const full = document.createElement("a");
      full.href = imageURL(m.image);
      full.target = "_blank";
      full.rel = "noopener";
      full.setAttribute("aria-label", t("查看原图"));
      const img = document.createElement("img");
      img.src = imageURL(m.image);
      img.alt = m.prompt;
      img.width = m.image.metadata?.width || m.width;
      img.height = m.image.metadata?.height || m.height;
      // Reserve the output dimensions before decoding so follow-scroll uses the final height.
      if (img.width > 0 && img.height > 0) {
        stage.style.width = `${img.width}px`;
        img.style.width = "100%";
        img.style.aspectRatio = `auto ${img.width} / ${img.height}`;
      }
      img.loading = "lazy";
      full.append(img);
      stage.append(full);
      result.append(stage);
      const actions = document.createElement("div");
      actions.className = "message-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "action edit-result";
      messageAction(edit, "edit", "继续修改");
      edit.disabled = busy;
      edit.onclick = () => {
        if (busy) return;
        setReference(m.image, "继续编辑这张图片");
        $("prompt").focus();
      };
      actions.append(edit);
      const dl = document.createElement("a");
      dl.className = "action";
      dl.href =
        "/qwen-cn/download?" +
        new URLSearchParams({
          filename: m.image.filename,
          subfolder: m.image.subfolder || "",
          type: m.image.type || "output",
        });
      dl.download = m.image.filename;
      messageAction(dl, "download", "保存图片");
      actions.append(dl);
      result.append(actions);
      entry.append(result);
    } else {
      const pending = document.createElement("p");
      pending.className = "message-state";
      pending.textContent = m.image_deleted
        ? t("图片已从图库删除")
        : m.status === "stopped"
          ? t("已停止")
          : m.status === "failed"
            ? translate(m.error || "生成失败")
            : t("生成中");
      if (m.status === "failed") {
        pending.classList.add("error");
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "action";
        retry.textContent = t("重新编辑");
        retry.onclick = () => {
          if (busy) return;
          $("prompt").value = m.prompt;
          setReference(m.reference?.filename ? m.reference : null);
          scheduleSave();
          $("prompt").focus();
        };
        entry.append(retry);
      }
      entry.append(pending);
    }
    if (openReasoning.has(m.id) && entry.querySelector(".reasoning"))
      entry.querySelector(".reasoning").open = true;
    if (existing) existing.replaceWith(entry);
    else root.insertBefore(entry, root.children[position] || null);
    position++;
  }
  for (const stale of oldEntries.values()) stale.remove();
  if (atBottom || force)
    requestAnimationFrame(() => {
      canvas.scrollTop = canvas.scrollHeight;
    });
  else canvas.scrollTop = oldTop;
  updateJumpButton();
}
async function selectChat(id) {
  if (id === current?.id && view === "chat") return;
  const version = beginNavigation();
  try {
    if (!(await saveDraft())) return;
    await window.AppShell?.leaveSettingsForNavigation?.();
    const fresh = await request(`/qwen-cn/chats/${id}`);
    if (version !== navigationVersion) return;
    if (fresh.deleted_at) {
      await setView("trash");
      return;
    }
    current = fresh;
    activeProjectId = window.ProjectWorkspace?.projectForChat(id)?.id || null;
    dirty = false;
    conflict = null;
    $("draftConflict").hidden = true;
    baseDraft = normalized(fresh.draft);
    showDraft(fresh.draft);
    setSave("");
    setStatus("");
    view = "chat";
    showView();
    history.replaceState(null, "", "#chat=" + encodeURIComponent(id));
    noteComposerLanded();
    setChatTitle();
    renderSidebar(true);
    updateActivity();
    render(true);
    if (innerWidth < 761) setSidebar(false);
    else temporarySidebar(false);
    restoreTransientDraft();
  } finally {
    endNavigation();
  }
}
async function newChat(projectId = null) {
  if (creatingChat) return;
  const version = beginNavigation();
  creatingChat = true;
  $("newChat").disabled = true;
  try {
    if (!(await saveDraft()) || version !== navigationVersion) return;
    await window.AppShell?.leaveSettingsForNavigation?.();
    if (projectId) {
      try { await request('/qwen-cn/projects/' + projectId); }
      catch (error) {
        if (version !== navigationVersion) return;
        if (error.status !== 404) throw error;
        await window.ProjectWorkspace.openIndex();
        return;
      }
    }
    if (version !== navigationVersion) return;
    current = null;
    activeProjectId = projectId;
    dirty = false;
    conflict = null;
    baseDraft = normalized({});
    $("draftConflict").hidden = true;
    showDraft({});
    setSave("");
    setStatus("");
    view = "chat";
    showView();
    history.replaceState(null, "", location.pathname + location.search);
    if (projectId) history.replaceState(null, '', '#project=' + encodeURIComponent(projectId) + '&new=1');
    noteComposerLanded();
    setChatTitle();
    renderSidebar(true);
    updateActivity();
    render(true);
    if (innerWidth < 761) setSidebar(false);
  else temporarySidebar(false);
    $("prompt").focus();
    restoreTransientDraft();
  } finally {
    creatingChat = false;
    $("newChat").disabled = false;
    endNavigation();
  }
}
function updateActivity() {
  if (stopFeedback) {
    const stopped = current?.id === stopFeedback.chatId
      ? current.messages.find((m) => m.id === stopFeedback.messageId) : null;
    if (!stopped || !["running", "submitting"].includes(stopped.status)) {
      stopFeedback = null;
      if (lastStatus === STOP_WAITING) setStatus("");
    }
  }
  const active = current?.messages.find((m) =>
    ["running", "submitting"].includes(m.status),
  );
  uploading = !!uploading;
  runStart = active ? (active.attempt_started ?? active.created) * 1000 : Date.now();
  setBusy(!!active || uploading || submitting);
  watchMessage(active);
  $("cancel").disabled = !active || stopFeedback?.messageId === active.id;
  if (active) {
    activeId = active.id;
    setPhase(active.phase, active.step, active.total);
  }
  document.querySelectorAll(".edit-result").forEach((b) => (b.disabled = busy));
  updateSendButton();
}
let connectionFailure = false;
function connectionError(e) {
  connectionFailure = true;
  const db = e.code === 'database_unavailable';
  setConnection(db ? '数据库暂不可用' : e.code === 'service_offline' ? '服务未连接' : '刷新失败');
  setStatus(e.code ? e.message : '界面刷新失败。请重试；这不代表数据库损坏。', true);
  if ($('retryConnection')) $('retryConnection').hidden = false;
}
function connectionRecovered() {
  setConnection('本地已连接');
  if (connectionFailure) { setStatus(''); connectionFailure = false; }
  if ($('retryConnection')) $('retryConnection').hidden = true;
}
function mergeTranscript(local, fresh) {
  const previous = new Map((local || []).map((message) => [message.id, message]));
  const live = (status) => ["running", "submitting"].includes(status);
  const attempt = (message) => Number(message?.attempt || 1);
  return (fresh || []).map((message) => {
    const prior = previous.get(message.id);
    if (!prior) return message;
    // A newer regenerate attempt replaces the previous answer. An older snapshot does not.
    if (attempt(message) > attempt(prior)) return message;
    if (attempt(message) < attempt(prior)) return prior;
    const priorLive = live(prior.status);
    const freshLive = live(message.status);
    // A slow snapshot must not turn a stopped reply back into an in-progress one.
    if (!priorLive && freshLive) return prior;
    // Keep a longer partial only while this snapshot is still streaming.
    // A finished snapshot is authoritative even after think-tag cleanup shortens it.
    if (!(priorLive && freshLive)) return message;
    const answer =
      (prior.answer || "").length > (message.answer || "").length
        ? prior.answer
        : message.answer;
    const reasoning =
      (prior.reasoning || "").length > (message.reasoning || "").length
        ? prior.reasoning
        : message.reasoning;
    if (answer === message.answer && reasoning === message.reasoning) return message;
    return { ...message, answer, reasoning };
  });
}
async function openRemainingChat() {
  // The list can predate another deletion. Try the next listed chat if needed.
  for (const chat of chats) {
    const previousNavigation = navigationVersion;
    try {
      await selectChat(chat.id);
      return;
    } catch (error) {
      if (navigationVersion !== previousNavigation + 1) return;
      if (error.status !== 404) {
        await newChat();
        throw error;
      }
      chats = chats.filter(candidate => candidate.id !== chat.id);
    }
  }
  await newChat();
}
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    chats = await request("/qwen-cn/chats");
    await window.ProjectWorkspace?.refresh();
    connectionRecovered();
    if (current) {
      const refreshId = current.id;
      const nav = navigationVersion;
      let fresh;
      try {
        fresh = await request(`/qwen-cn/chats/${refreshId}`);
      } catch (error) {
        if (current?.id !== refreshId || nav !== navigationVersion) return;
        if (error.status !== 404) throw error;
      }
      if (current?.id !== refreshId || nav !== navigationVersion) return;
      if (!fresh || fresh.deleted_at) {
        // A foreground navigation or save still owns the composer until it settles.
        if (navigationFlight || saving) return;
        if (dirty && !stashTransientDraft(baseDraft, true)) {
          volatileRemovedDrafts.set(refreshId, {
            chatId: refreshId, projectId: activeProjectId, title: current.title, draft: draft(),
          });
        }
        clearTimeout(saveTimer);
        chats = chats.filter(chat => chat.id !== refreshId);
        current = null;
        dirty = false;
        conflict = null;
        $("draftConflict").hidden = true;
        baseDraft = normalized({});
        noteComposerLanded();
        showDraft({});
        setSave("");
        if (view === "chat") await openRemainingChat();
      } else if (Number(fresh.version) < Number(current.version)) {
        // This response was read before the turn now on screen. Keep that turn.
      } else {
        if (
          !dirty &&
          !saving &&
          !conflict &&
          fresh.draft_version !== current.draft_version
        ) {
          showDraft(fresh.draft);
          baseDraft = normalized(fresh.draft);
        }
        if (!saving) {
          current = {
            ...fresh,
            messages: mergeTranscript(current.messages, fresh.messages),
            draft_version: dirty ? current.draft_version : fresh.draft_version,
          };
          if (!dirty) baseDraft = normalized(fresh.draft);
        }
      }
    }
    setChatTitle();
    updateActivity();
    if (view === "chat") render();
    else if (view === "gallery" && galleryItems.length <= 60)
      await loadGallery();
    else if (view === "trash") await loadTrash();
    renderSidebar();
    renderRemovedDrafts();
    window.ProjectWorkspace?.refreshView();
  } catch (e) {
    connectionError(e);
  } finally {
    refreshing = false;
  }
}
let desktopPinned = false;
function syncSidebar() {
  const pinned = document.body.classList.contains('sidebar-open');
  const temporary = document.body.classList.contains('sidebar-temporary');
  const visible = pinned || temporary;
  $('sidebar').dataset.state = innerWidth <= 760 ? (pinned ? 'mobile-overlay' : 'mobile-closed') : pinned ? 'pinned' : temporary ? 'temporary' : 'collapsed';
  $('homeNav').setAttribute('aria-expanded', String(visible));
  $('sidebarToggle').setAttribute('aria-expanded', String(pinned));
  $('sidebarToggle').setAttribute('aria-pressed', String(pinned));
  $('sidebarToggle').ariaLabel = t(pinned ? '收起侧边栏' : '固定侧边栏');
  $('mobileMenu').setAttribute('aria-expanded', String(pinned));
  $('mainContent').inert = (pinned && innerWidth <= 760) || document.body.classList.contains('settings-surface-open');
  $('sidebar').inert = !visible && innerWidth <= 760;
  $('historyPanel').inert = !visible;
}
function temporarySidebar(open) {
  if (innerWidth <= 760 || document.body.classList.contains('sidebar-open')) return;
  document.body.classList.toggle('sidebar-temporary', open);
  syncSidebar();
}
function setSidebar(open, options = {}) {
  const wasOpen = document.body.classList.contains('sidebar-open');
  document.body.classList.remove('sidebar-temporary');
  document.body.classList.toggle('sidebar-open', open);
  if (innerWidth > 760) {
    desktopPinned = open;
    try { localStorage.setItem('qwen-studio-sidebar', open ? 'open' : 'closed'); } catch {}
  }
  syncSidebar();
  if (options.focus === false) return;
  if (innerWidth <= 760) {
    if (open) $('sidebarToggle').focus();
    else if (wasOpen) $('mobileMenu').focus();
  }
}
$('homeNav').onclick = () => newChat().catch(e => setStatus(e.message, true));
$('homeNav').addEventListener('pointerenter', e => {
  if (e.pointerType === 'mouse') temporarySidebar(true);
});
$('sidebar').addEventListener('pointerleave', () => {
  if (!$('chatList').querySelector(':popover-open') && !$('historyPanel').contains(document.activeElement)) temporarySidebar(false);
});
$('sidebar').addEventListener('focusout', () => queueMicrotask(() => {
  if (!$('sidebar').contains(document.activeElement) && !$('sidebar').matches(':hover')) temporarySidebar(false);
}));
document.addEventListener('pointerdown',e => {
  if (!$('sidebar').contains(e.target)) temporarySidebar(false);
});
document.addEventListener('keydown', e => {
  if(e.key === 'Escape' && !e.defaultPrevented && document.body.classList.contains('sidebar-temporary')) {
    const modal = e.target.closest?.('dialog[open]');
    if (modal && modal.id !== 'preferencesDialog') return;
    e.preventDefault();
    e.stopPropagation();
    temporarySidebar(false); $('homeNav').focus();
  }
});
$('sidebarToggle').onclick = () => setSidebar(!document.body.classList.contains('sidebar-open'));
$('sidebarShade').onclick = () => setSidebar(false);
$('headerNewChat').onclick = () => newChat(activeProjectId).catch(e => setStatus(e.message,true));
$("newChat").onclick = () => newChat().catch((e) => setStatus(e.message, true));
$("keepDraft").onclick = () =>
  resolveConflict(true).catch((e) => setStatus(e.message, true));
$("useRemoteDraft").onclick = () =>
  resolveConflict(false).catch((e) => setStatus(e.message, true));
$("renameChat").onclick = () => {
  if (!current) return;
  $("chatName").value = current.title;
  $("renameError").hidden = true;
  LiquidLayers.open($("renameDialog"));
  $("chatName").focus();
  $("chatName").select();
};
$("renameForm").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("chatName").value.trim();
  if (!name) {
    $("renameError").textContent = t("请输入对话名称");
    $("renameError").hidden = false;
    $("chatName").focus();
    return;
  }
  const button = e.submitter;
  button.disabled = true;
  try {
    if (!(await saveDraft())) return;
    const latest = await request(`/qwen-cn/chats/${current.id}`);
    current = await request(
      `/qwen-cn/chats/${current.id}`,
      json("PATCH", { version: latest.draft_version, title: name }),
    );
    await LiquidLayers.close($("renameDialog"));
    setChatTitle();
    await refresh();
  } catch (e) {
    $("renameError").textContent = translate(e.message);
    $("renameError").hidden = false;
  } finally {
    button.disabled = false;
  }
};
$("closeRename").onclick = () => LiquidLayers.close($("renameDialog"));
$("prompt").addEventListener("input", scheduleSave);
$("size").onchange = scheduleSave;
$("quality").onchange = scheduleSave;
$("removeRef").onclick = () => setReference(null);
$("upload").onclick = () => $("file").click();
function uploadOrigin() {
  return {
    navigation: navigationVersion,
    projectId: activeProjectId || null,
    chatId: current?.id || null,
    hash: location.hash,
    composerEpoch,
  };
}
// Opening another chat bumps navigationVersion before the read returns.
// A failed read leaves the same id, address, and draft on screen, so the
// finished upload still belongs there. composerEpoch changes only when a
// navigation lands, including a leave and a later return to the same chat.
// Two projects with no chat id are not the same composer. A new chat can
// gain an id from the 450ms autosave without landing elsewhere. A read that
// has not landed is not a leave and not a failure yet.
function uploadStillOnOrigin(origin) {
  if (!origin || origin.composerEpoch !== composerEpoch) return false;
  if ((origin.projectId || null) !== (activeProjectId || null)) return false;
  const chatId = current?.id || null;
  const started = origin.chatId || null;
  if (started)
    return started === chatId && (origin.hash || "") === location.hash;
  return true;
}
$("file").onchange = async () => {
  const f = $("file").files[0];
  if (!f || busy) return;
  if (f.size > 20 * 1024 * 1024) {
    $("file").value = "";
    setStatus("参考图片最大为 20 MB。", true);
    return;
  }
  if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) {
    $("file").value = "";
    setStatus("请选择 PNG、JPEG 或 WebP 图片。", true);
    return;
  }
  const origin = uploadOrigin();
  uploading = true;
  runStart = Date.now();
  setBusy(true);
  setPhase("读取参考图片");
  try {
    const form = new FormData();
    const suffix =
      f.type === "image/jpeg"
        ? "jpg"
        : f.type === "image/webp"
          ? "webp"
          : "png";
    form.append("image", f, `参考图_${crypto.randomUUID()}.${suffix}`);
    form.append("type", "input");
    const result = await request("/qwen-cn/uploads", {
      method: "POST",
      body: form,
    });
    // Creating the no-id draft from this result can resolve after the open
    // lands and replace that chat while the editor still shows its text.
    await whenForegroundNavigationSettles();
    if (!uploadStillOnOrigin(origin)) {
      setStatus("已离开选择图片时的对话，参考图没有加入当前草稿。", true);
      return;
    }
    // The failed open already explained itself. Keep that message, and use
    // the registered file on the composer that is still on screen.
    const keepOpenFailure = origin.navigation !== navigationVersion && lastError;
    setReference(
      {
        filename: result.name,
        subfolder: result.subfolder,
        type: result.type || "input",
      },
      "上传的参考图片",
    );
    await saveDraft();
    if (uploadStillOnOrigin(origin) && !keepOpenFailure)
      setStatus("参考图已就绪，请输入修改要求。");
  } catch (e) {
    if (uploadStillOnOrigin(origin)) setStatus(e.message, true);
  } finally {
    uploading = false;
    setBusy(false);
    updateActivity();
    $("file").value = "";
  }
};
$("form").onsubmit = async (e) => {
  e.preventDefault();
  if (!$("prompt").value.trim()) {
    $("prompt").focus();
    return;
  }
  await sendTurn();
};
$("cancel").onclick = async () => {
  if (!activeId) return;
  const feedback = { chatId: current.id, messageId: activeId };
  stopFeedback = feedback;
  setStatus(STOP_WAITING);
  $("cancel").disabled = true;
  try {
    await request(`/qwen-cn/messages/${feedback.messageId}/stop`, json("POST", {}));
  } catch (e) {
    if (stopFeedback === feedback) {
      stopFeedback = null;
      if (current?.id === feedback.chatId && lastStatus === STOP_WAITING)
        setStatus(e.message, true);
    }
  } finally {
    updateActivity();
  }
};
window.addEventListener("pagehide", () => {
  if (dirty) stashTransientDraft(baseDraft, !conflict);
  if (dirty && current && !conflict) {
    const body = JSON.stringify({
      version: current.draft_version,
      draft: draft(),
    });
    navigator.sendBeacon(
      `/qwen-cn/chats/${current.id}/draft`,
      new Blob([body], { type: "application/json" }),
    );
  }
});
window.addEventListener("focus", () => refresh());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refresh();
});
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
let themePreference =
  document.documentElement.dataset.themePreference || "system";
function applyTheme(preference, persist = false) {
  themePreference = ["light", "dark", "system"].includes(preference)
    ? preference
    : "system";
  const theme =
    themePreference === "system"
      ? systemTheme.matches
        ? "dark"
        : "light"
      : themePreference;
  document.documentElement.dataset.themePreference = themePreference;
  document.documentElement.dataset.theme = theme;
  for (const [id, value] of [
    ["themeLight", "light"],
    ["themeDark", "dark"],
    ["themeSystem", "system"],
  ])
    $(id).setAttribute("aria-pressed", String(themePreference === value));
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(
    document.documentElement,
  )
    .getPropertyValue("--bg")
    .trim();
  if (persist) {
    try {
      localStorage.setItem("qwen-studio-theme", themePreference);
    } catch {}
  }
}
$("themeLight").onclick = () => applyTheme("light", true);
$("themeDark").onclick = () => applyTheme("dark", true);
$("themeSystem").onclick = () => applyTheme("system", true);
systemTheme.addEventListener("change", () => {
  if (themePreference === "system") applyTheme("system");
});
window.addEventListener("storage", (e) => {
  if (e.key === "qwen-studio-theme" || e.key === null) applyTheme(e.newValue);
});
applyTheme(themePreference);

function showView() {
  $("jumpLatest").hidden = true;
  document.querySelector(".settings").open = false;
  $("appStatus").hidden = true;
  $("chatScroll").hidden = view !== "chat";
  $("form").hidden = view !== "chat";
  $("galleryView").hidden = view !== "gallery";
  $("trashView").hidden = view !== "trash";
  setChatTitle();
  window.ProjectWorkspace?.syncView();
}
async function setView(next) {
  const version = beginNavigation();
  try {
    if (!(await saveDraft()) || version !== navigationVersion) return;
    await window.AppShell?.leaveSettingsForNavigation?.();
    setStatus("");
    view = next;
    showView();
    history.replaceState(
      null,
      "",
      next === "chat"
        ? "#chat=" + encodeURIComponent(current?.id || "")
        : "#" + next,
    );
    noteComposerLanded();
    renderSidebar(true);
    if (next === "gallery") await loadGallery();
    else if (next === "trash") await loadTrash();
    else render(true);
    if (innerWidth < 761) setSidebar(false);
    else temporarySidebar(false);
  } finally {
    endNavigation();
  }
}
async function deleteChat(id) {
  if (id === current?.id && !(await saveDraft())) return;
  await request(`/qwen-cn/chats/${id}`, json("DELETE", {}));
  lastDeleted = id;
  $("deleteToast").hidden = false;
  $("deleteNotice").textContent = t("对话已移入回收站，图片仍保留在图库。");
  chats = await request("/qwen-cn/chats");
  if (id === current?.id) {
    current = null;
    dirty = false;
    conflict = null;
    $("draftConflict").hidden = true;
    showDraft({});
    setBusy(false);
    if (view === "chat") {
      if (chats.length) await selectChat(chats[0].id);
      else await newChat();
    }
  }
  renderSidebar(true);
  if (view === "gallery") await loadGallery();
  if (view === "trash") await loadTrash();
}
async function restoreChat(id, open = false) {
  await request(`/qwen-cn/chats/${id}/restore`, json("POST", {}));
  chats = await request("/qwen-cn/chats");
  renderSidebar(true);
  await loadTrash();
  if (view === "gallery") await loadGallery();
  if (open) await selectChat(id);
  $("deleteToast").hidden = true;
}
async function loadTrash() {
  trashItems = await request("/qwen-cn/trash");
  renderTrash();
  await window.HanzMedia?.render();
}
function renderTrash(force = false) {
  const sig = JSON.stringify(trashItems) + language;
  if (!force && sig === trashSignature) return;
  trashSignature = sig;
  const root = $("trashList");
  root.replaceChildren();
  $("trashEmpty").hidden = !!trashItems.length;
  for (const chat of trashItems) {
    const row = document.createElement("div");
    row.className = "trash-row";
    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = t(chat.title);
    const meta = document.createElement("p");
    meta.textContent =
      (language === "en" ? `${chat.count} messages` : `${chat.count} 条记录`) +
      " · " +
      t("图片未删除");
    info.append(title, meta);
    const restore = document.createElement("button");
    restore.type = "button";
    restore.className = "action";
    restore.textContent = t("恢复对话");
    restore.onclick = () =>
      restoreChat(chat.id, true).catch((e) => setStatus(e.message, true));
    const purge = document.createElement("button");
    purge.type = "button";
    purge.className = "action danger-link";
    purge.textContent = t("永久删除");
    purge.onclick = () => window.HanzFeatures?.purge(chat, purge);
    row.append(info, restore, purge);
    root.append(row);
  }
}
async function loadGallery(more = false) {
  if (galleryLoading) {
    if (!more) galleryPending = true;
    return;
  }
  galleryLoading = true;
  $("galleryRetry").hidden = true;
  const q = $("gallerySearch").value.trim(),
    offset = more ? galleryNext : 0;
  if (more && offset === null) {
    galleryLoading = false;
    return;
  }
  $("galleryGrid").setAttribute("aria-busy", "true");
  $("loadMore").disabled = true;
  if (!galleryItems.length && (!gallerySignature || q !== galleryQuery)) {
    $("galleryEmpty").hidden = false;
    $("galleryEmpty").textContent = t("正在加载…");
  }
  try {
    const page = await request(
      "/qwen-cn/gallery?" +
        new URLSearchParams({ q, offset: String(offset), limit: "60" }),
    );
    if (q !== $("gallerySearch").value.trim()) {
      galleryPending = true;
      return;
    }
    galleryQuery = q;
    galleryItems = more ? [...galleryItems, ...page.items] : page.items;
    galleryTotal = page.total;
    galleryNext = page.next_offset;
    if (gallerySelection) {
      const latest = galleryItems.find(
        (item) => item.id === gallerySelection.id,
      );
      if (latest) {
        gallerySelection = latest;
        renderGallerySelection();
      }
    }
    renderGallery();
  } catch (e) {
    $("galleryRetry").hidden = false;
    if (!galleryItems.length) {
      $("galleryEmpty").textContent = t("加载失败，请重试。");
      $("galleryEmpty").hidden = false;
    }
    throw e;
  } finally {
    galleryLoading = false;
    $("galleryGrid").setAttribute("aria-busy", "false");
    $("loadMore").disabled = false;
    if (galleryPending) {
      galleryPending = false;
      loadGallery().catch((e) => setStatus(e.message, true));
    }
  }
}
$("galleryRetry").onclick = () => loadGallery().catch(e => setStatus(e.message, true));
function renderGallery(force = false) {
  $("galleryEmpty").hidden = !!galleryItems.length;
  $("galleryEmpty").textContent = t(
    galleryQuery ? "没有匹配的图片" : "暂无图片",
  );
  const sig =
    JSON.stringify(
      galleryItems.map((m) => [m.id, m.chat_deleted, m.chat_title]),
    ) +
    galleryTotal +
    galleryQuery +
    galleryNext +
    language;
  if (!force && sig === gallerySignature) return;
  gallerySignature = sig;
  const root = $("galleryGrid");
  root.replaceChildren();
  $("galleryCount").textContent =
    language === "en" ? `${galleryTotal} images` : `${galleryTotal} 张图片`;
  $("galleryEmpty").hidden = !!galleryItems.length;
  $("galleryEmpty").textContent = t(
    galleryQuery ? "没有匹配的图片" : "暂无图片",
  );
  $("loadMore").hidden = galleryNext === null;
  window.HanzGallery.render(root, galleryItems, {
    imageURL, language,
    onOpen(item, trigger) {
      gallerySelection = item;
      renderGallerySelection();
      $('imageDialog').querySelector('.image-info').open = false;
      LiquidLayers.open($("imageDialog"), trigger);
    },
    onTrash(item, trigger) { window.HanzFeatures?.deleteImage(item, trigger); },
  });
}
function renderGallerySelection() {
  const item = gallerySelection;
  if (!item) return;
  $("galleryPreview").src = imageURL(item.image);
  $("galleryPreview").alt = item.prompt;
  $("galleryPrompt").textContent = item.prompt;
  $("galleryMeta").textContent =
    t(item.chat_title) +
    (item.chat_deleted ? " · " + t("此对话已移入回收站") : "");
  $("galleryDownload").href =
    "/qwen-cn/download?" +
    new URLSearchParams({
      filename: item.image.filename,
      subfolder: item.image.subfolder || "",
      type: item.image.type || "output",
    });
  $("galleryDownload").download = item.image.filename;
  messageAction($("galleryDownload"), "download", "保存图片");
  messageAction($("galleryEdit"), "edit", "继续修改");
  $("galleryOpenChat").hidden = !!item.chat_deleted;
  $("galleryRestore").hidden = !item.chat_deleted || !!item.chat_purged;
}
$("galleryNav").onclick = () =>
  setView("gallery").catch((e) => setStatus(e.message, true));
$("trashNav").onclick = () =>
  setView("trash").catch((e) => setStatus(e.message, true));
$("deleteCurrent").onclick = () => {
  if (current) deleteChat(current.id).catch((e) => setStatus(e.message, true));
};
$("undoDelete").onclick = () => {
  if (lastDeleted)
    restoreChat(lastDeleted, true).catch((e) => setStatus(e.message, true));
};
$("dismissToast").onclick = () => ($("deleteToast").hidden = true);
$("loadMore").onclick = () =>
  loadGallery(true).catch((e) => setStatus(e.message, true));
let searchTimer;
$("gallerySearch").oninput = () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(
    () => loadGallery().catch((e) => setStatus(e.message, true)),
    250,
  );
};
$("closeImage").onclick = () => {
  LiquidLayers.close($("imageDialog"));
  gallerySelection = null;
};
function clearGallerySelection() {
  gallerySelection = null;
}
$("imageDialog").addEventListener("close", clearGallerySelection);
$("imageDialog").addEventListener("beforetoggle", (event) => {
  if (event.newState === "closed") clearGallerySelection();
});
$("galleryOpenChat").onclick = async () => {
  const item = gallerySelection;
  await LiquidLayers.close($("imageDialog"));
  selectChat(item.chat_id).catch((e) => setStatus(e.message, true));
};
$("galleryRestore").onclick = async () => {
  const item = gallerySelection;
  await LiquidLayers.close($("imageDialog"));
  restoreChat(item.chat_id, true).catch((e) => setStatus(e.message, true));
};
$("galleryEdit").onclick = async () => {
  try {
    const item = gallerySelection;
    await LiquidLayers.close($("imageDialog"));
    if (item.chat_deleted) await newChat();
    else await selectChat(item.chat_id);
    setReference(item.image, "继续编辑这张图片");
    await saveDraft();
    $("prompt").focus();
  } catch (e) {
    setStatus(e.message, true);
  }
};
let initialized = false, initRunning = false, appReady = false, refreshTimer = null, initRetry = null;
async function init() {
  if (initRunning) return;
  initRunning = true;
  clearTimeout(initRetry);
  if (!initialized) {
    captureLanguage();
    initialized = true;
  }
  if ($("retryConnection")) $("retryConnection").onclick = () => appReady ? refresh() : init();
  $("language").onclick = () => applyLanguage(language === "en" ? "zh" : "en");
  applyLanguage(language, false);
  try {
    desktopPinned = true;
    try {
      const pref = localStorage.getItem("qwen-studio-sidebar");
      if (pref) desktopPinned = pref === "open";
    } catch {}
    setSidebar(desktopPinned && innerWidth > 760);
    const health = await request("/qwen-cn/health");
    dispatchEvent(new CustomEvent("hanz-health", {detail:health}));
    if ($("databasePath")) $("databasePath").title = health.database || "";
    if ($("settingsDatabasePathDisplay")) $("settingsDatabasePathDisplay").textContent = health.database || "";
    chats = await request("/qwen-cn/chats");
    await window.ProjectWorkspace?.refresh();
    const id = new URLSearchParams(location.hash.slice(1)).get("chat");
    const projectId = new URLSearchParams(location.hash.slice(1)).get("project");
    if (projectId) {
      if (new URLSearchParams(location.hash.slice(1)).get('new')) await newChat(projectId);
      else await window.ProjectWorkspace?.open(projectId);
    }
    else if (location.hash === '#projects') await window.ProjectWorkspace?.openIndex();
    else if (location.hash === "#gallery") await setView("gallery");
    else if (location.hash === "#trash") await setView("trash");
    else {
      const existing = chats.some(c => c.id === id);
      if (existing) await selectChat(id);
      else await newChat();
    }
    connectionRecovered();
    appReady = true;
    renderRemovedDrafts();
    loadModels();
    clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      if (!document.hidden) refresh();
    }, 3000);
  } catch (e) {
    connectionError(e);
    initRetry = setTimeout(init, 5000);
  } finally { initRunning = false; }
}

function readOptions() {
  return {
    mode: $("mode").value,
    // Autosave may run while discovery is pending. Do not pin an unverified
    // browser preference to a new draft, even if that draft gets an id first.
    model: draftModel || (catalogOnline && $("chatModel").value) || undefined,
    thinking: $("thinking").value,
    temperature: Number($("temperature").value),
    max_tokens: Number($("maxTokens").value),
    cfg: Number($("cfg").value),
    seed: $("seed").value === "" ? null : Number($("seed").value),
  };
}
function showOptions(o) {
  for (const [id, key] of [
    ["mode", "mode"],
    ["thinking", "thinking"],
    ["temperature", "temperature"],
    ["maxTokens", "max_tokens"],
    ["cfg", "cfg"],
    ["seed", "seed"],
  ])
    $(id).value = o[key] ?? "";
  renderModels();
}
function renderModels() {
  const select = $("chatModel");
  const available = (key) => modelCatalog.some((m) => m.key === key);
  let selected = draftModel || preferredModel;
  if (catalogOnline && !draftModel && !available(selected))
    selected = catalogDefault || "";
  select.replaceChildren();
  for (const m of modelCatalog) {
    const size = Number.isFinite(m.size_bytes)
      ? " · " + (m.size_bytes / 1024 ** 3).toFixed(1) + " GB" : "";
    select.add(new Option((m.display_name || m.key) + size, m.key));
  }
  if (!available(selected)) {
    const label = selected
      ? selected + (catalogOnline ? " · " + t("不可用") : "")
      : t("暂无对话模型");
    const missing = new Option(label, selected);
    missing.disabled = true;
    select.add(missing);
  }
  select.value = selected;
  if (catalogOnline !== null && !$("refreshModels").disabled)
    $("modelStatus").textContent = catalogOnline
      ? t("本地模型") + " · " + modelCountLabel(modelCatalog.length)
      : t("模型离线");
  updateOptions();
}
function updateOptions() {
  const model = modelCatalog.find((m) => m.key === $("chatModel").value);
  const imageMode = $("mode").value === "image";
  $("chatModel").hidden = imageMode;
  $("modeHint").classList.toggle("image-model-hint", imageMode);
  const supports = model?.architecture === "qwen3";
  $("thinking").disabled = busy || !supports;
  $("thinking").title = supports ? "" : t("模型不支持思考开关");
  if (model && !supports) $("thinking").value = "off";
  $("temperatureValue").textContent = Number($("temperature").value).toFixed(1);
  $("cfgValue").textContent = Number($("cfg").value).toFixed(1);
  $("modeHint").textContent =
    $("mode").value === "image"
      ? "Qwen Image 2.1"
      : $("mode").value === "chat"
        ? model?.display_name || $("chatModel").value
        : t("本地对话与生图");
}
function loadModels() {
  if (!modelRefresh)
    modelRefresh = refreshModelCatalog().finally(() => { modelRefresh = null; });
  return modelRefresh;
}
async function refreshModelCatalog() {
  $("refreshModels").disabled = true;
  $("modelStatus").textContent = t("刷新中…");
  try {
    const data = await request("/qwen-cn/models");
    catalogOnline = !!data.online;
    modelCatalog = catalogOnline ? data.models : [];
    catalogDefault = modelCatalog.find(m => m.key === data.default)?.key
      || modelCatalog.find(m => m.loaded_instances?.length)?.key || modelCatalog[0]?.key;
    modelCatalog.sort((a, b) =>
      Number(b.key === catalogDefault) - Number(a.key === catalogDefault)
      || a.size_bytes - b.size_bytes);
  } catch {
    catalogOnline = false;
    modelCatalog = [];
    catalogDefault = null;
  } finally {
    $("connectLM").hidden = catalogOnline;
    $("refreshModels").disabled = false;
    renderModels();
  }
}
$("refreshModels").onclick = loadModels;
$("connectLM").onclick = async () => {
  try {
    $("connectLM").disabled = true;
    await request("/qwen-cn/lm/start", json("POST", {}));
    await loadModels();
  } catch (e) {
    setStatus(e.message, true);
  } finally {
    $("connectLM").disabled = false;
  }
};
for (const id of [
  "mode",
  "chatModel",
  "thinking",
  "temperature",
  "maxTokens",
  "cfg",
  "seed",
])
  $(id).addEventListener("input", () => {
    if (id === "chatModel") draftModel = preferredModel = $("chatModel").value;
    updateOptions();
    try {
      localStorage.setItem("hanzagent-options", JSON.stringify({...readOptions(), model: preferredModel}));
    } catch {}
    scheduleSave();
  });
$("prompt").addEventListener("keydown", (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    if (!busy) $("form").requestSubmit();
  }
});
function watchMessage(m) {
  if (!m) {
    liveEvents?.close();
    liveEvents = null;
    liveMessageId = null;
    return;
  }
  if (liveMessageId === m.id) return;
  liveEvents?.close();
  liveMessageId = m.id;
  const events = new EventSource(`/qwen-cn/messages/${m.id}/events`);
  liveEvents = events;
  events.onmessage = (e) => {
    const updated = JSON.parse(e.data);
    if (current?.id !== updated.chat_id) return;
    const i = current.messages.findIndex((x) => x.id === updated.id);
    if (i >= 0) current.messages[i] = updated;
    render();
    if (["running", "submitting"].includes(updated.status))
      setPhase(updated.phase, updated.step, updated.total);
    else {
      events.close();
      liveMessageId = null;
      liveEvents = null;
      updateActivity();
      refresh();
      loadModels();
    }
  };
  events.onerror = () => {
    events.close();
    if (liveEvents === events) {
      liveEvents = null;
      liveMessageId = null;
    }
  };
}
async function regenerateTurn(message) {
  if (busy || submitting || !current || !message?.id) return;
  if (chats.some((c) => c.active && c.id !== current.id)) return;
  submitting = true;
  updateSendButton();
  const id = current.id;
  try {
    runStart = Date.now();
    setBusy(true);
    setPhase("理解你的请求");
    document.querySelector("#form .settings").open = false;
    const restarted = await request(
      `/qwen-cn/messages/${message.id}/regenerate`,
      json("POST", { request_key: crypto.randomUUID() }),
    );
    if (current?.id === id) {
      const index = current.messages.findIndex((item) => item.id === message.id);
      if (index >= 0) current.messages[index] = restarted;
      render(true);
    }
    if (current?.id !== id) {
      await refresh();
      return;
    }
    const submitted = await request(`/qwen-cn/chats/${id}`);
    if (current?.id !== id) return;
    current = {
      ...submitted,
      messages: mergeTranscript(current.messages, submitted.messages),
    };
    await refresh();
    render(true);
  } catch (e) {
    setStatus("生成失败：" + e.message, true);
  } finally {
    submitting = false;
    updateActivity();
  }
}
async function sendTurn(overrides) {
  if (busy || submitting || chats.some((c) => c.active && c.id !== current?.id))
    return;
  const input = overrides?.prompt ?? $("prompt").value;
  if (!input.trim()) return;
  submitting = true;
  updateSendButton();
  try {
    if ((modelRefresh || !catalogOnline) && $("mode").value !== "image") {
      const epoch = composerEpoch;
      await loadModels();
      if (epoch !== composerEpoch || input !== $("prompt").value) return;
    }
    if (!current) dirty = true;
    if (!(await saveDraft())) return;
    if (view === 'project') {
      view = 'chat';
      showView();
      history.replaceState(null, '', '#chat=' + encodeURIComponent(current.id));
    }
    const payload = {
      ...draft(),
      ...overrides,
      prompt: input,
      request_key: crypto.randomUUID(),
    };
    if (!modelCatalog.some(m => m.key === payload.model))
      payload.model_unavailable = true;
    const id = current.id;
    runStart = Date.now();
    setBusy(true);
    setPhase("理解你的请求");
    document.querySelector("#form .settings").open = false;
    await request(`/qwen-cn/chats/${id}/send`, json("POST", payload));
    if (current?.id !== id) {
      await refresh();
      return;
    }
    const submitted = await request(`/qwen-cn/chats/${id}`);
    if (current?.id !== id) return;
    dirty = false;
    current = submitted;
    baseDraft = normalized(current.draft);
    showDraft(current.draft);
    await refresh();
    render(true);
  } catch (e) {
    setStatus("生成失败：" + e.message, true);
  } finally {
    submitting = false;
    updateActivity();
  }
}
function escapeHTML(text) {
  return text.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function inlineMarkdown(text) {
  // Hold each code span out of emphasis so markers inside it stay literal.
  // Bold or italic can still wrap one or more of those spans.
  const escaped = escapeHTML(text);
  let marker = "\u0000";
  while (escaped.includes(marker)) marker += "\u0000";
  const codes = [];
  const held = escaped.replace(/`([^`]+)`/g, (_, body) => {
    const token = marker + codes.length + marker;
    codes.push(body);
    return token;
  });
  const marked = held
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return marked.replace(
    new RegExp(marker + "(\\d+)" + marker, "g"),
    (_, index) => "<code>" + codes[index] + "</code>",
  );
}
function markdown(target, text) {
  const parts = text.split(/```([^\n`]*)\n([\s\S]*?)(?:```|$)/g);
  for (let i = 0; i < parts.length; i += 3) {
    const plain = parts[i];
    let paragraph = [], list = null;
    const flushParagraph = () => {
      if (!paragraph.length) return;
      const p = document.createElement("p");
      p.innerHTML = inlineMarkdown(paragraph.join("\n"));
      target.append(p);
      paragraph = [];
    };
    for (const line of plain.split("\n")) {
      if (!line.trim()) {
        flushParagraph();
        list = null;
        continue;
      }
      const heading = /^(#{1,4})\s+(.+)$/.exec(line);
      const item = /^\s*(?:([-*])|(\d+)[.)])\s+(.+)$/.exec(line);
      if (heading) {
        flushParagraph();
        list = null;
        const el = document.createElement("h" + Math.min(4, heading[1].length + 1));
        el.innerHTML = inlineMarkdown(heading[2]);
        target.append(el);
      } else if (item) {
        flushParagraph();
        const tag = item[2] ? "OL" : "UL";
        if (!list || list.tagName !== tag) {
          list = document.createElement(tag.toLowerCase());
          if (item[2]) list.start = Number(item[2]);
          target.append(list);
        }
        const li = document.createElement("li");
        li.innerHTML = inlineMarkdown(item[3]);
        list.append(li);
      } else {
        list = null;
        paragraph.push(line);
      }
    }
    flushParagraph();
    if (i + 2 < parts.length) {
      const block = document.createElement("div");
      block.className = "code-block";
      const label = document.createElement("span");
      label.textContent = parts[i + 1] || "code";
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "action";
      copy.textContent = t("复制");
      copy.onclick = () => copyText(parts[i + 2], copy);
      const pre = document.createElement("pre"),
        code = document.createElement("code");
      code.textContent = parts[i + 2];
      pre.append(code);
      block.append(label, copy, pre);
      target.append(block);
    }
  }
}
async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    if (button.classList.contains("message-action")) {
      LocalMessageActions.refreshAction(button, "check", t("已复制"));
      setTimeout(
        () => LocalMessageActions.refreshAction(button, "copy", t("复制")),
        1400,
      );
    } else {
      button.textContent = t("已复制");
      setTimeout(() => (button.textContent = t("复制")), 1400);
    }
  } catch (e) {
    setStatus("复制失败，请选择文本后复制。", true);
  }
}
function renderAnswer(entry, m) {
  const answer = document.createElement("div");
  answer.className = "assistant-message";
  if (m.reasoning) {
    const details = document.createElement("details");
    details.className = "reasoning";
    const summary = document.createElement("summary");
    summary.textContent = t("思考过程");
    const text = document.createElement("div");
    text.textContent = m.reasoning;
    details.append(summary, text);
    answer.append(details);
  }
  if (m.answer) {
    const body = document.createElement("div");
    body.className = "markdown";
    markdown(body, m.answer);
    answer.append(body);
  }
  if (["submitting", "running"].includes(m.status)) {
    const status = document.createElement("p");
    status.className = "stream-status";
    status.textContent = t(m.phase);
    answer.append(status);
  }
  if (
    m.status === "failed" ||
    m.status === "stopped" ||
    m.phase === "达到回答长度上限"
  ) {
    const status = document.createElement("p");
    status.className =
      "message-state" + (m.status === "failed" ? " error" : "");
    status.textContent = translate(m.error || m.phase);
    answer.append(status);
  }
  if (!["submitting", "running"].includes(m.status)) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    if (m.answer) {
      const copy = document.createElement("button");
      copy.className = "action";
      copy.type = "button";
      messageAction(copy, "copy", "复制");
      copy.onclick = () => copyText(m.answer, copy);
      actions.append(copy);
    }
    const retry = document.createElement("button");
    retry.className = "action edit-result";
    retry.type = "button";
    messageAction(retry, "retry", "重新生成");
    retry.disabled = busy;
    retry.onclick = () => regenerateTurn(m);
    actions.append(retry);
    window.ProjectWorkspace?.extendAnswer(actions, m);
    answer.append(actions);
  }
  entry.append(answer);
}

function updateSendButton() {
  const other = chats.some((c) => c.active && c.id !== current?.id);
  const empty = !$("prompt").value.trim();
  const blocked = busy || submitting || other;
  const generate = $("generate");
  generate.disabled = blocked;
  generate.classList.toggle("is-empty", empty && !blocked);
  generate.setAttribute("aria-disabled", String(blocked || empty));
  generate.title = other
    ? t("另一个对话正在生成内容")
    : empty
      ? t("输入消息后发送")
      : "";
  $("generateLabel").textContent = t(submitting ? "正在提交…" : "发送");
}
function resizePrompt() {
  const el = $("prompt");
  el.style.height = "auto";
  el.style.height =
    Math.min(el.scrollHeight, innerHeight < 650 ? 100 : 180) + "px";
}
function updateJumpButton() {
  const el = $("chatScroll");
  $("jumpLatest").hidden =
    view !== "chat" || el.scrollHeight - el.scrollTop - el.clientHeight < 160;
}
$("chatScroll").addEventListener("scroll", updateJumpButton, { passive: true });
$("jumpLatest").onclick = () => {
  $("chatScroll").scrollTo({
    top: $("chatScroll").scrollHeight,
    // Streaming renders would interrupt a smooth scroll before it reaches the bottom.
    behavior: busy || matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth",
  });
};
$("mobileMenu").onclick = () => setSidebar(true);
const settings = document.querySelector(".settings"),
  settingsSummary = settings.querySelector("summary");
function closeSettings() {
  LiquidLayers.closeSettings();
}
settings.addEventListener("toggle", () => {
  document.body.classList.toggle("settings-open", settings.open);
  settingsSummary.setAttribute("aria-expanded", String(settings.open));
  if (settings.open) $("closeSettings").focus();
});
$("closeSettings").onclick = closeSettings;
$("form").addEventListener(
  "invalid",
  (e) => {
    if (e.target === $("prompt")) {
      e.preventDefault();
      if (!busy) $("prompt").focus();
      return;
    }
    if (settings.contains(e.target)) {
      LiquidLayers.openSettings();
      requestAnimationFrame(() => e.target.focus());
    }
  },
  true,
);
document.addEventListener("pointerdown", (e) => {
  if (settings.open && !settings.contains(e.target))
    LiquidLayers.closeSettings({ focus: false });
});
document.addEventListener("keydown", (e) => {
  const modal = e.target.closest?.("dialog[open]");
  const settingsPage = modal?.id === "preferencesDialog";
  if (e.defaultPrevented || (modal && !settingsPage)) return;
  if (settingsPage && e.key !== "Escape") return;
  if (e.key === "Escape" && settings.open) {
    e.preventDefault();
    e.stopPropagation();
    closeSettings();
    return;
  }
  const sidebarModal =
    innerWidth <= 760 && document.body.classList.contains("sidebar-open");
  if (e.key === "Escape" && sidebarModal) {
    e.preventDefault();
    e.stopPropagation();
    setSidebar(false);
    return;
  }
  const scope = sidebarModal
    ? $("sidebar")
    : settings.open
      ? $("settingsPanel")
      : null;
  if (e.key === "Tab" && scope) {
    const focusable = [
      ...scope.querySelectorAll(
        "button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),summary",
      ),
    ].filter((el) => el.getClientRects().length);
    const first = focusable[0],
      last = focusable.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});
matchMedia("(max-width:760px)").addEventListener("change", () => {
  const pinned = desktopPinned;
  setSidebar(innerWidth > 760 && pinned);
  settings.open = false;
});
addEventListener("appshell-surface", () => {
  if (
    document.body.classList.contains("settings-surface-open") &&
    innerWidth <= 760 &&
    (document.body.classList.contains("sidebar-open") ||
      document.body.classList.contains("sidebar-temporary"))
  ) {
    setSidebar(false, { focus: false });
    return;
  }
  syncSidebar();
});
window.addEventListener("resize", () => {
  document.querySelectorAll(".chat-row-menu:popover-open").forEach(menu => menu.hidePopover());
  syncSidebar();
  resizePrompt();
});
for (const button of document.querySelectorAll("[data-suggestion]"))
  button.onclick = () => {
    if (busy) return;
    const kind = button.dataset.suggestion;
    $("mode").value = kind;
    $("prompt").value =
      kind === "chat"
        ? language === "en"
          ? "Help me organize an idea: "
          : "帮我梳理一个想法："
        : language === "en"
          ? "Draw a quiet garden in soft morning light, as a minimalist illustration."
          : "画一座晨光中的安静花园，简洁插画，柔和色彩。";
    updateOptions();
    scheduleSave();
    $("prompt").focus();
  };
window.addEventListener("hashchange", () => {
  const hash = location.hash;
  const projectId = new URLSearchParams(hash.slice(1)).get('project');
  if (projectId) {
    (new URLSearchParams(hash.slice(1)).get('new') ? newChat(projectId) : window.ProjectWorkspace.open(projectId)).catch(e => setStatus(e.message, true));
  } else if (hash === '#projects') window.ProjectWorkspace.openIndex().catch(e => setStatus(e.message, true));
  else if (hash === "#gallery" || hash === "#trash")
    setView(hash.slice(1)).catch((e) => setStatus(e.message, true));
  else {
    const id = new URLSearchParams(hash.slice(1)).get("chat");
    if (id) selectChat(id).catch((e) => setStatus(e.message, true));
    else newChat().catch((e) => setStatus(e.message, true));
  }
});
init();
