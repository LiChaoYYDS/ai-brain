汉字谜题 — 技术总结文档

项目概述

一个基于 FastAPI + DeepSeek API 的 AI 汉字猜谜互动网页应用。用户可以在多个会话中与 AI 进行汉字谜题对战，支持"AI 出题"和"用户出题"两种模式，所有会话历史持久化到本地文件系统。

---

🏗 技术栈

  层级   	技术                   	版本/说明                             
  后端框架 	FastAPI              	Python Web 框架，自动生成 OpenAPI 文档     
  AI 接口	OpenAI SDK → DeepSeek	兼容 OpenAI 格式，使用 deepseek-v4-pro 模型
  数据校验 	Pydantic v2          	FastAPI 内置的请求体模型校验                
  前端   	原生 HTML + CSS + JS   	无框架，三栏 Flex 布局                    
  持久化  	JSON 文件系统            	每个会话一个 .json 文件                   
  服务器  	Uvicorn              	ASGI 服务器                          

---

🏛 架构总览

    ┌─────────────────────────────────────────────────────────────┐
    │                      Browser (index.html)                     │
    │  ┌──────────┐  ┌──────────────────┐  ┌────────────────────┐  │
    │  │ 左侧栏     │  │ 中间会话区       │  │ 右侧介绍栏          │  │
    │  │ Logo      │  │ 消息气泡列表     │  │ 基本介绍/玩法/...  │  │
    │  │ 新建游戏  │  │ 输入框 + 发送    │  │                   │  │
    │  │ 会话列表  │  │                 │  │                   │  │
    │  └──────────┘  └──────────────────┘  └────────────────────┘  │
    │                          │  fetch/API                         │
    └──────────────────────────┼──────────────────────────────────┘
                               │
    ┌──────────────────────────┼──────────────────────────────────┐
    │              FastAPI  (localhost:8000)                       │
    │  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐ │
    │  │new_session│  │session_list│  │ ai/chat  │  │ save_session │ │
    │  │  POST    │  │   GET    │  │  POST   │  │   POST     │ │
    │  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────┬───────┘ │
    │       └──────────────┴──────────────┴───────────────┘         │
    │                            │                                  │
    │                    ┌───────┴───────┐                          │
    │                    │  session/*.json │                         │
    │                    │  (文件存储)      │                         │
    │                    └───────────────┘                          │
    │                            │                                  │
    │                    ┌───────┴───────┐                          │
    │                    │  DeepSeek API  │                         │
    │                    └───────────────┘                          │
    └──────────────────────────────────────────────────────────────┘

---

📂 文件结构

    汉字谜题/
    ├── main.py                # FastAPI 后端入口，6 个 API 路由
    ├── static/
    │   ├── index.html         # 三栏布局页面骨架
    │   ├── style.css          # 深色主题样式（~570 行）
    │   └── script.js          # 前端交互逻辑（~250 行）
    └── session/               # 自动创建，存放 *.json 会话文件

---

📡 API 接口一览

  方法    	路径                 	请求体                        	功能                  
  POST  	/api/new_session   	无                          	创建新会话，返回 session_id 
  GET   	/api/get_session   	session_id (query)         	获取指定会话的完整消息         
  GET   	/api/session_list  	无                          	获取所有会话列表（按时间降序）     
  POST  	/api/save_session  	{session_id, message}      	保存消息到文件             
  POST  	/api/ai/chat       	{role, content, session_id}	发送消息给 AI 并保存        
  DELETE	/api/delete_session	session_id (query)         	删除指定会话文件            
  DELETE	/api/clear_session 	session_id (query)         	清空指定会话的消息           
  GET   	/                  	无                          	返回 static/index.html

后端代码结构（main.py）

    main.py
    ├── 工具函数
    │   ├── generate_session_id()     → 用时间戳生成 ID
    │   └── write_session_to_file()   → 写文件通用工具函数
    ├── Pydantic 模型
    │   ├── SessionRequest(session_id, message)
    │   └── ChatRequest(role, content, session_id)
    ├── API 路由
    │   ├── POST /api/new_session
    │   ├── GET  /api/get_session
    │   ├── GET  /api/session_list    → 排序后返回
    │   ├── DELETE /api/delete_session
    │   ├── POST /api/save_session
    │   ├── POST /api/ai/chat         → 核心：读取历史 → 注入 system prompt → 调 AI → 写回
    │   └── GET  /
    └── 启动入口 (uvicorn)

---

🧩 关键技术点与避坑指南

1️⃣ 会话隔离（最重要）

    ❌ 错误做法：用全局变量 messages = [] 累积消息
        → 所有会话共用同一个数组，切换会话后上下文串混
    
    ✅ 正确做法：从文件读取当前会话的历史
        def ai_chat(data):
            with open(f"session/{data.session_id}.json") as f:
                session_data = json.load(f)
            history = session_data["message"]   # ← 每个会话独立
            history.append(user_msg)
            ...
            write_session_to_file(data.session_id, history)

每次发消息都重读文件，保证多会话上下文完全隔离。

2️⃣ 前端 init() 时序问题

    ❌ 旧代码：sessions = await response.json()
        → 后端返回 {code, data}，sessions 变成了对象，不是数组
        → 后续 .find() 方法不存在 → 静默崩溃
    
    ✅ 正确做法：sessions = data.data || []
    
    ❌ 旧代码：document.addEventListener('DOMContentLoaded', init)
        → 脚本在 <body> 末尾加载，DOMContentLoaded 存在时序不确定性
    
    ✅ 推荐：脚本在 </body> 前加载，可直接执行 init()
        或 DOMContentLoaded + .catch() 兜底

关键原则： <script> 在 <body> 末尾时 DOM 已就绪，可以直接调 init()；使用 DOMContentLoaded 则务必加 .catch() 捕获 async 异常，否则报错会静默吞掉。

3️⃣ 事件循环与 async 陷阱

    // ❌ init() 是 async，返回 Promise
    init();
    
    // 如果内部 await 抛出异常 → Unhandled Promise Rejection
    // 浏览器只在控制台打印灰色警告，不报红，页面看起来白屏
    
    // ✅ 必须处理
    init().catch(err => console.error("init 出错:", err));

4️⃣ 后端 Pydantic 模型类型必须匹配

    class SessionRequest(BaseModel):
        session_id: str
        message: list      # ← 必须是 list，不是 str

前端发 message: [{role, content}, ...]，后端类型写 str → FastAPI 自动返回 422，前端 response.ok 为 false，表现就是"保存失败"。

5️⃣ System Prompt 注入策略

    # system prompt 只传给 AI，不写入会话文件
    system_prompt = "你是「汉字谜题」AI 猜谜助手..."
    
    api_messages = [{"role": "system", "content": system_prompt}] + history
    api_messages.append(user_msg)
    
    response = client.chat.completions.create(messages=api_messages, ...)
    
    # 写文件时只写 history（不含 system prompt）
    history.append({"role": "assistant", "content": ai_content})
    write_session_to_file(session_id, history)

这样每次加载历史时不会重复累积 system prompt。

6️⃣ OpenAI SDK 返回对象不可直接序列化

    # ❌ messages.append(response.choices[0].message)
    #    → ChatCompletionMessage 不是 JSON 可序列化对象
    
    # ✅ 提取为 dict
    ai_msg = response.choices[0].message
    messages.append({"role": ai_msg.role, "content": ai_msg.content})

7️⃣ 会话列表排序

    # session_id 格式为 "%Y%m%d_%H%M%S"（如 20260617_123456）
    # 可直接按字符串降序排列，最新在前
    session_list.sort(key=lambda x: x["session_id"], reverse=True)

8️⃣ 用户消息必须双写

    # 用户消息既要发给 AI（api_messages），也要写入文件（history）
    history.append({"role": data.role, "content": data.content})
    api_messages.append({"role": data.role, "content": data.content})

漏掉 history.append → 用户消息不保存；漏掉 api_messages.append → AI 收不到当前输入。

9️⃣ 前端 handleSend 双渲染

    // 用户消息先插入本地 → 立即渲染（无等待感）
    session.message.push({ role: 'user', content: `<p>${escapeHtml(text)}</p>` });
    renderMessages();
    
    // 后端返回后插入 AI 回复 → 再次渲染
    const res = await fetch('/api/ai/chat', { ... });
    const data = await res.json();
    session.message.push({ role: 'assistant', content: `<p>${escapeHtml(data.message)}</p>` });
    renderMessages();

注意后端 data.choices[0].message.content 的取值路径来自 DeepSeek 的响应结构。

🔟 CSS 三栏布局要点

    body { display: flex; height: 100vh; overflow: hidden; }
    .sidebar-left { width: 260px; flex-shrink: 0; }
    .main-content { flex: 1; min-width: 0; }
    .sidebar-right { width: 310px; flex-shrink: 0; overflow-y: auto; }

右侧栏需要 overflow-y: auto 独立滚动；中间区域 min-width: 0 防止 Flex 溢出。

---

⚠️ 开发踩坑清单（速查）

  #   	症状                  	根因                                      
  1   	页面白屏，无报错            	init() 是 async 未 catch；或 sessions 被赋值为对象
  2   	发消息无显示              	addMessage 漏调 renderMessages()          
  3   	切换会话消息混串            	全局 messages 列表被所有会话共用                   
  4   	后端返回 422            	Pydantic 类型不匹配（如 str vs list）           
  5   	JSON 序列化报错          	ChatCompletionMessage 对象直接传给 json.dump  
  6   	只保存了 AI 回复          	用户消息只追加到 api_messages 没追加到 history      
  7   	会话列表只返回一条           	return 写在 for 循环内部                      
  8   	DOMContentLoaded 没触发	不常见；脚本在 </body> 前可直接调 init()            
  9   	刷新后多一个空白会话          	init() 里无条件调用 createNewSession()        
  10  	清空对话后页面空白           	没调后端保存空数组，刷新后旧数据又回来了                    

---

▶️ 启动方式

    # 设置 API Key（DeepSeek 兼容 OpenAI 格式）
    set DEEPSEEK_API_KEY=sk-xxxxxxxxxxxxxxxxxxxxxxxx
    
    # 启动服务器
    python main.py
    
    # 浏览器访问
    http://localhost:8000
