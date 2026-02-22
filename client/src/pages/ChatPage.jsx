import { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { Send, Bot, User, Loader2, Activity, Moon, Sun } from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

function generateSessionId() {
  const stored = localStorage.getItem('vibecheck_session');
  if (stored) return stored;
  const id = 'sess_' + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
  localStorage.setItem('vibecheck_session', id);
  return id;
}

export default function ChatPage() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const sessionId = useRef(generateSessionId());

  useEffect(() => {
    // Connect to Socket.IO
    const socket = io(API_URL, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      // Join chat session
      socket.emit('chat:join', { sessionId: sessionId.current });
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    // Receive chat history
    socket.on('chat:history', (data) => {
      if (data.history && data.history.length > 0) {
        setMessages(data.history.map((m) => ({
          role: m.role,
          text: m.text,
          time: new Date(m.time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        })));
      } else {
        // Add welcome message if no history
        setMessages([{
          role: 'bot',
          text: 'Hey! 👋 Main hoon VibeCheck — tera AI college buddy. Kuch bhi baat kar mere se, I\'m here for you! 😊\n\nTry /help for commands.',
          time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        }]);
      }
    });

    // Receive typing indicator
    socket.on('chat:typing', (data) => {
      setIsTyping(data.typing);
    });

    // Receive response
    socket.on('chat:response', (data) => {
      setIsTyping(false);
      if (data.text) {
        setMessages((prev) => [...prev, {
          role: 'bot',
          text: data.text,
          photo: data.photo,
          time: new Date(data.time || Date.now()).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        }]);
      }
    });

    // Receive proactive trigger messages (scheduled by LLM)
    socket.on('chat:trigger', (data) => {
      if (data.text) {
        setMessages((prev) => [...prev, {
          role: 'bot',
          text: data.text,
          time: new Date(data.time || Date.now()).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          isTrigger: true,
        }]);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const sendMessage = () => {
    const text = input.trim();
    if (!text || !socketRef.current) return;

    // Add user message to UI
    setMessages((prev) => [...prev, {
      role: 'user',
      text,
      time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    }]);

    // Send via Socket.IO
    socketRef.current.emit('chat:message', { text });

    setInput('');
    inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const hour = new Date().getHours();
  const isNight = hour >= 21 || hour < 6;

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-purple-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg h-[90vh] flex flex-col bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">

        {/* Header */}
        <div className="bg-gradient-to-r from-sky-500 to-purple-500 px-5 py-4 flex items-center gap-3">
          <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center backdrop-blur-sm">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1">
            <h1 className="text-white font-bold text-lg">VibeCheck</h1>
            <p className="text-white/70 text-xs">
              {connected ? '● Online' : '○ Connecting...'} • Your AI college buddy
            </p>
          </div>
          <div className="text-white/60">
            {isNight ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3" id="messages-container">
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div className={`flex gap-2 max-w-[85%] ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                {/* Avatar */}
                <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-1 ${
                  msg.role === 'user'
                    ? 'bg-sky-100 text-sky-600'
                    : 'bg-purple-100 text-purple-600'
                }`}>
                  {msg.role === 'user' ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
                </div>

                {/* Bubble */}
                <div>
                  <div className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-sky-500 text-white rounded-br-md'
                      : 'bg-gray-100 text-gray-800 rounded-bl-md'
                  }`}>
                    {msg.text}
                  </div>
                  {msg.photo && (
                    <img
                      src={msg.photo}
                      alt="meme"
                      className="mt-2 rounded-xl max-w-[200px] border border-gray-200"
                      onError={(e) => { e.target.style.display = 'none'; }}
                    />
                  )}
                  <p className={`text-[10px] mt-1 ${
                    msg.role === 'user' ? 'text-right' : 'text-left'
                  } text-gray-400`}>
                    {msg.time}
                  </p>
                </div>
              </div>
            </div>
          ))}

          {/* Typing indicator */}
          {isTyping && (
            <div className="flex justify-start">
              <div className="flex gap-2 items-center">
                <div className="w-7 h-7 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center">
                  <Bot className="w-3.5 h-3.5" />
                </div>
                <div className="bg-gray-100 px-4 py-3 rounded-2xl rounded-bl-md">
                  <div className="flex gap-1">
                    <span className="w-2 h-2 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-2 h-2 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-2 h-2 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Quick actions */}
        <div className="px-4 pb-2 flex gap-2 overflow-x-auto">
          {[
            { label: '😊 Mood', text: '/mood' },
            { label: '📚 Exam Help', text: 'Mera exam aa raha hai bohot tension hai' },
            { label: '😟 Low Feel', text: 'Aaj bahut low feel ho raha hai' },
            { label: '📞 Resources', text: '/resources' },
          ].map((action) => (
            <button
              key={action.label}
              onClick={() => {
                setInput(action.text);
                inputRef.current?.focus();
              }}
              className="flex-shrink-0 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 rounded-full text-xs text-gray-600 transition-colors"
            >
              {action.label}
            </button>
          ))}
        </div>

        {/* Input */}
        <div className="px-4 py-3 border-t border-gray-100">
          <div className="flex gap-2">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Kuch bhi bata... 💬"
              rows={1}
              className="flex-1 px-4 py-2.5 bg-gray-100 rounded-xl text-sm resize-none focus:outline-none focus:ring-2 focus:ring-sky-300 transition-all"
              style={{ maxHeight: '80px' }}
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim() || !connected}
              className="w-10 h-10 bg-sky-500 hover:bg-sky-600 text-white rounded-xl flex items-center justify-center disabled:opacity-40 transition-all flex-shrink-0"
            >
              {isTyping ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
