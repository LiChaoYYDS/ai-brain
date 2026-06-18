import os
from os.path import exists
from datetime import datetime
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from openai import OpenAI
import json
import logging
from typing import Any

from starlette.responses import JSONResponse

app=FastAPI()
app.mount("/static", StaticFiles(directory="static"), name="static")
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")


def generate_session_id():
    return datetime.now().strftime("%Y%m%d_%H%M%S")

#创建session目录
if not exists("session"):
    os.mkdir("session")

class SessionRequest(BaseModel):
    session_id: str
    message: list
class ChatRequest(BaseModel):
    role: str
    content: str
    session_id: str
class ApiResponse(BaseModel):
    code: int
    message: str
    data: Any = None

#异常捕获
@app.exception_handler(Exception)
async def exception_handler(request, exc):
    logging.error("服务器内部错误: %s", exc)
    return JSONResponse(content={"code": 500, "message": "服务器内部错误", "data": None})
#新建会话
@app.post("/api/new_session")
def new_session():
    logging.info("新建会话")
    # 生成新的session
    session_id = generate_session_id()
    session={
        "current_session": session_id,
        "message": []
    }
    # 保存会话信息
    with open(f"session/{session_id}.json", "w") as f:
        json.dump(session,f,ensure_ascii= False, indent=4)
    return ApiResponse(code=200, message="会话创建成功", data=session_id)

#获取会话
@app.get("/api/get_session")
def get_session(session_id: str):
    logging.info("获取会话")
    if exists(f"session/{session_id}.json"):
        with open(f"session/{session_id}.json", "r") as f:
            session = json.load(f)
            return ApiResponse(code=200, message="会话获取成功", data=session)
    return ApiResponse(code=404, message="会话不存在", data=None)

#展示会话列表
@app.get("/api/session_list")
def session_list():
    logging.info("展示会话列表")
    session_list = []
    for file in os.listdir("session"):
        if file.endswith(".json"):
            session_id = file[:-5]
            with open(f"session/{file}", "r", encoding="utf-8") as f:
                session = json.load(f)
                message = session["message"]
                data={
                    "session_id": session_id,
                    "message": message
                }
                session_list.append(data)
    # 按 session_id（时间戳）降序排列，最新在前
    session_list.sort(key=lambda x: x["session_id"], reverse=True)
    return ApiResponse(code=200, message="会话列表获取成功", data=session_list)

#删除会话
@app.delete("/api/delete_session")
def delete_session(session_id: str):
    logging.info("删除会话")
    if exists(f"session/{session_id}.json"):
        os.remove(f"session/{session_id}.json")
        return ApiResponse(code=200, message="会话删除成功")
    return ApiResponse(code=404, message="会话不存在")

# ==== 写文件工具函数 ====
def write_session_to_file(session_id: str, message: list):
    session = {
        "current_session": session_id,
        "message": message
    }
    with open(f"session/{session_id}.json", "w", encoding="utf-8") as f:
        json.dump(session, f, ensure_ascii=False, indent=4)

#保存会话
@app.post("/api/save_session")
def save_session(data: SessionRequest):
    write_session_to_file(data.session_id, data.message)
    return ApiResponse(code=200, message="会话保存成功")
#发送消息
#=======为了保证会话隔离，我们必须在方法内部定义history会话，每次发送消息时，都需要重新读取指定的会话文件，并更新会话记录 ====
@app.post("/api/ai/chat")
def ai_chat(data: ChatRequest):
    logging.info("ai_chat 收到消息: %s", data)
    client = OpenAI(
        api_key=os.environ.get('DEEPSEEK_API_KEY'),
        base_url="https://api.deepseek.com")

    # 从文件读取当前会话的历史消息
    session_file = f"session/{data.session_id}.json"
    if exists(session_file):
        with open(session_file, "r", encoding="utf-8") as f:
            session_data = json.load(f)
        history = session_data["message"]
    else:
        history = []

    # 注入系统提示词（不保存到文件，只传给 AI）
    system_prompt = (
        "你是「汉字谜题」AI 猜谜助手。你的核心玩法包括：\n"
        "📝 自己出题 — 用户描述一个汉字，你猜谜底\n"
        "❓ AI 出题 — 你给用户出汉字谜题，让用户来猜\n"
        "💡 求助提示 — 用户猜不出时，你给出线索\n"
        "📊 积分统计 — 每猜对一题累积得分（你记录积分）\n\n"
        "请根据用户的输入判断意图，主动发起谜题挑战或帮用户解谜。"
    )
    #注意，这里的api_messages每次都基于history来重新更新的，而不是每次追加一条记录
    api_messages = [{"role": "system", "content": system_prompt}] + history

    # 追加用户消息（同时写入 history 用于保存）
    history.append({"role": data.role, "content": data.content})
    api_messages.append({"role": data.role, "content": data.content})

    # 调用 AI（传完整历史上下文 + 系统提示词）
    response = client.chat.completions.create(
        model="deepseek-v4-pro",
        messages=api_messages,
        stream=False,
        reasoning_effort="high",
        extra_body={"thinking": {"type": "enabled"}}
    )
    ai_message = response.choices[0].message
    history.append({"role": ai_message.role, "content": ai_message.content})
    write_session_to_file(data.session_id, history)
    print("messages===> ", history)

    return ApiResponse(code=200, message="消息发送成功", data=response)
#清空对话
@app.delete("/api/clear_session")
def clear_session(session_id: str):
    logging.info("清空对话")
    if exists(f"session/{session_id}.json"):
        with open(f"session/{session_id}.json", "w", encoding="utf-8")as f:
            json.dump({"current_session": session_id, "message": []}, f, ensure_ascii=False, indent=4)
        return ApiResponse(code=200, message="会话清空成功")
    return ApiResponse(code=404, message="会话不存在")

@app.get("/")
def read_root():
    return FileResponse("static/index.html")




if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)