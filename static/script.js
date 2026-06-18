console.log("1 - 脚本文件开始加载");

/* ============================================================
   汉字谜题 — script.js
   功能：会话管理、消息渲染、后端 API 交互
   ============================================================ */

(function () {
  'use strict';

  console.log("2 - IIFE 开始执行");

  // ==================== DOM 引用 ====================
  const chatMessages = document.getElementById('chatMessages');
  const chatInput    = document.getElementById('chatInput');
  const btnSend      = document.getElementById('btnSend');
  const btnNewGame   = document.getElementById('btnNewGame');
  const btnClearChat = document.getElementById('btnClearChat');
  const sessionList  = document.getElementById('sessionList');
  const chatTitle    = document.getElementById('chatTitle');

  console.log("3 - DOM 元素引用完成", {
    chatMessages: !!chatMessages,
    chatInput: !!chatInput,
    btnSend: !!btnSend,
    btnNewGame: !!btnNewGame,
    btnClearChat: !!btnClearChat,
    sessionList: !!sessionList,
    chatTitle: !!chatTitle,
  });

  // ==================== 状态 ====================
  let sessions = [];
  let currentSessionId = null;

  // ==================== 新建会话 ====================
  async function createNewSession() {
    console.log("4 - createNewSession 被调用");
    try {
      const res = await fetch('http://localhost:8000/api/new_session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await res.json();
      console.log("5 - 新建会话返回:", data);
      if (data.code === 200) {
        const newSession = { session_id: data.data, message: [] };
        sessions.unshift(newSession);
        currentSessionId = newSession.session_id;
        console.log("6 - 当前会话ID:", currentSessionId);
        // 保存当前会话（第一次保存空消息）
      if(await saveCurrentSession()){
          console.log("7 - 保存成功")
      }else {
          console.error("7 - 保存失败")
      }
      }
      await renderSessionList();
    } catch (err) {
      console.error("新建会话失败:", err);
    }
  }
  // ==================== 保存当前会话 ====================
  async function saveCurrentSession(){
      console.log("7 - saveCurrentSession 被调用",getCurrentSession())
      const response = await fetch('http://localhost:8000/api/save_session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
              session_id: currentSessionId,
              message: getCurrentSession().message
          })
      })
      if (response.ok) {
          console.log("8 - 保存成功")
          return true
      } else {
          console.error("9 - 保存失败，状态码:", response.status)
          return false
      }
  }
  // ==================== 获取当前会话 ====================
  function getCurrentSession() {
    return sessions.find(s => s.session_id === currentSessionId) || sessions[0];
  }

  // ==================== 渲染消息 ====================
  function renderMessages() {
    const session = getCurrentSession();
    if (!session) {
      console.log("renderMessages: 无会话");
      return;
    }
    chatMessages.innerHTML = session.message.map(msg => {
      const isUser = msg.role === 'user';
      return `
        <div class="message ${isUser ? 'user' : 'assistant'}">
          <div class="avatar ${isUser ? 'user-avatar' : 'ai-avatar'}">${isUser ? '🧑' : '🤖'}</div>
          <div class="bubble">
            <div class="bubble-label">${isUser ? '你' : '汉字谜题'}</div>
            ${msg.content}
          </div>
        </div>
      `;
    }).join('');
  }

  // ==================== 更新标题 ====================
  function updateTitle() {
    const s = getCurrentSession();
    if (s) chatTitle.textContent = '会话：' + s.session_id;
  }

  // ==================== 渲染会话列表 ====================
  async function renderSessionList() {
    console.log("7 - renderSessionList 被调用");
    try {
      const res = await fetch('http://localhost:8000/api/session_list', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await res.json();
      sessions = data.data || [];
      console.log("8 - 会话列表:", sessions);
      sessionList.innerHTML = sessions.map(s =>
        `<li class="session-item ${s.session_id === currentSessionId ? 'active' : ''}"
             data-id="${s.session_id}">
           <span class="s-dot"></span>
           <span class="s-time">${s.session_id}</span>
         </li>`
      ).join('');
      sessionList.querySelectorAll('.session-item').forEach(el => {
        el.addEventListener('click', () => switchSession(el.dataset.id));
      });
    } catch (err) {
      console.error("获取会话列表失败:", err);
    }
  }

  // ==================== 切换会话 ====================
  function switchSession(id) {
    if (id === currentSessionId) return;
    currentSessionId = id;
    renderSessionList();
    renderMessages();
    updateTitle();
  }

  // ==================== 发送消息 ====================
  async function handleSend() {
    const text = chatInput.value.trim();
    if (!text) return;
    chatInput.value = '';

    const session = getCurrentSession();
    if (!session) return;

    session.message.push({ role: 'user', content: `<p>${escapeHtml(text)}</p>` });
    console.log("9 - 发送消息:", session.message)
    renderMessages();
    const response = await fetch('http://localhost:8000/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
                role: 'user',
                content: text,
                session_id: currentSessionId
        })
    })
    const resParse=await response.json()
    console.log("10 - 接收消息:", resParse)
    if (response.ok){
        session.message.push({ role: 'assistant', content: `<p>${escapeHtml(resParse.data.choices[0].message.content)}</p>`})
        renderMessages()
        console.log("11 - 发送消息成功")
    }  else {
        console.error("12 - 接收消息失败，状态码:", response.status)
    }
  }

  // ==================== 新建游戏 ====================
  async function handleNewGame() {
    await createNewSession();
    await renderSessionList();
    renderMessages();
    updateTitle();
  }

  // ==================== 清空对话 ====================
  async function handleClearChat() {
    const session = getCurrentSession();
    if (session) {
      session.message = [];
      // 通过 save_session 接口清空文件内容
      await fetch('http://localhost:8000/api/save_session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
              session_id: session.session_id,
              message: []
          })
      });
      renderMessages();
    }
  }

  // ==================== HTML 转义 ====================
  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // ==================== 初始化 ====================
  async function init() {
    console.log("9 - init() 开始执行");

    // 先加载已有会话列表
    await renderSessionList();

    // 无会话时才新建，否则选中最新（第一个）会话
    if (sessions.length === 0) {
      await createNewSession();
    } else {
      currentSessionId = sessions[0].session_id;
    }

    renderMessages();
    updateTitle();

    // 绑定事件
    btnSend.addEventListener('click', handleSend);
    chatInput.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    });
    btnNewGame.addEventListener('click', handleNewGame);
    btnClearChat.addEventListener('click', handleClearChat);
    console.log("10 - init() 执行完毕");
  }

  // ==================== 启动 ====================
  // 标准做法：等待 DOM 解析完成
  console.log("11 - 注册 DOMContentLoaded 监听器");
  document.addEventListener('DOMContentLoaded', function () {
    console.log("12 - DOMContentLoaded 触发了！");
    init().catch(err => console.error("init 出错:", err));
  });

  console.log("13 - IIFE 执行完毕，等待 DOMContentLoaded");
})();
