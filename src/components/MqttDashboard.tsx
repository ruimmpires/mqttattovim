import React, { useState, useEffect, useCallback, useRef } from 'react';
import mqtt, { MqttClient } from 'mqtt';
import { 
  Activity, 
  Wifi, 
  WifiOff, 
  Send, 
  Plus, 
  Trash2, 
  Terminal, 
  Settings, 
  LineChart as ChartIcon,
  MessageSquare,
  Play,
  Square,
  AlertCircle
} from 'lucide-react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from 'recharts';
import { motion, AnimatePresence } from 'framer-motion';

interface Message {
  id: string;
  topic: string;
  payload: string;
  timestamp: Date;
  type: 'received' | 'sent';
}

interface TopicSubscription {
  topic: string;
  color: string;
}

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

const MQTT_URL = (import.meta as any).env.VITE_MQTT_BROKER_URL || 'wss://g0mesp1res.dynip.sapo.pt:8884';
const MQTT_USER = (import.meta as any).env.VITE_MQTT_USERNAME || '';
const MQTT_PASS = (import.meta as any).env.VITE_MQTT_PASSWORD || '';

export default function MqttDashboard() {
  const [client, setClient] = useState<MqttClient | null>(null);
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [error, setError] = useState<string | null>(null);
  const [brokerUrl, setBrokerUrl] = useState(MQTT_URL);
  const [clientId, setClientId] = useState(`ai-studio-web-${Math.random().toString(16).slice(2, 6)}`);
  const [username, setUsername] = useState(MQTT_USER);
  const [password, setPassword] = useState(MQTT_PASS);
  
  const [subscriptions, setSubscriptions] = useState<TopicSubscription[]>([
    { topic: 'home/watertemp/1/tx', color: COLORS[0] },
    { topic: 'home/watertemp/2', color: COLORS[1] },
    { topic: 'home/temp/1/tx', color: COLORS[2] },
    { topic: 'home/temp/2', color: COLORS[3] },
    { topic: 'home/hum/1/tx', color: COLORS[4] },
    { topic: 'home/hum/2', color: COLORS[5] }
  ]);
  const [newTopic, setNewTopic] = useState('');
  
  const [messages, setMessages] = useState<Message[]>([]);
  const [publishTopic, setPublishTopic] = useState('home/watertemp/1/tx');
  const [publishPayload, setPublishPayload] = useState('{"value": 42}');
  
  const [chartData, setChartData] = useState<any[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [msgRate, setMsgRate] = useState(0);
  const msgCountRef = useRef(0);
  const lastRateUpdateRef = useRef(Date.now());
  const maxChartPoints = 50;

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      const elapsed = (now - lastRateUpdateRef.current) / 1000;
      if (elapsed >= 1) {
        setMsgRate(msgCountRef.current / elapsed);
        msgCountRef.current = 0;
        lastRateUpdateRef.current = now;
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleConnect = useCallback(() => {
    if (client) {
      client.end();
      setClient(null);
    }

    setError(null);
    setStatus('connecting');
    
    let connectionUrl = brokerUrl;
    if (!connectionUrl.startsWith('ws://') && !connectionUrl.startsWith('wss://')) {
      const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
      connectionUrl = `${protocol}${connectionUrl}`;
    } else if (window.location.protocol === 'https:' && connectionUrl.startsWith('ws://')) {
      connectionUrl = connectionUrl.replace('ws://', 'wss://');
    }

    // Ensure the URL has the /mqtt path if it's a bare domain/port
    try {
      const urlObj = new URL(connectionUrl);
      if (urlObj.pathname === '/' || urlObj.pathname === '') {
        urlObj.pathname = '/mqtt';
        connectionUrl = urlObj.toString();
      }
    } catch (e) {
      console.error('Invalid URL:', connectionUrl);
    }

    console.log(`[MQTT] Connecting to: ${connectionUrl} as client: ${clientId}`);
    console.log(`[MQTT] Auth Status - Username: ${username ? 'Provided' : 'None'}, Password: ${password ? 'Provided' : 'None'}`);

    try {
      const options = {
        clientId,
        username: username || undefined,
        password: password || undefined,
        clean: true,
        connectTimeout: 30000,
        reconnectPeriod: 5000,
        rejectUnauthorized: false,
        protocolVersion: 4 as 4,
        path: new URL(connectionUrl).pathname,
      };

      const mqttClient = mqtt.connect(connectionUrl, options);

      mqttClient.on('connect', () => {
        setStatus('connected');
        subscriptions.forEach(sub => {
          mqttClient.subscribe(sub.topic);
        });
      });

      mqttClient.on('error', (err) => {
        console.error('MQTT Error:', err);
        setError(err.message || String(err));
        setStatus('error');
      });

      mqttClient.on('close', () => {
        setStatus('disconnected');
      });

      mqttClient.on('message', (topic, payload) => {
        const payloadStr = payload.toString();
        const byteSize = new Blob([payloadStr]).size;
        
        setTotalBytes(prev => prev + byteSize);
        msgCountRef.current += 1;

        const newMessage: Message = {
          id: Math.random().toString(36).slice(2, 11),
          topic,
          payload: payloadStr,
          timestamp: new Date(),
          type: 'received'
        };

        setMessages(prev => [newMessage, ...prev].slice(0, 100));

        // Try to parse as number for chart
        try {
          const data = JSON.parse(payloadStr);
          const value = typeof data === 'number' ? data : (data.value || data.val || parseFloat(payloadStr));
          
          if (!isNaN(value)) {
            setChartData(prev => {
              const newPoint = {
                time: new Date().toLocaleTimeString(),
                [topic]: value,
                fullTime: new Date()
              };
              const updated = [...prev, newPoint];
              return updated.slice(-maxChartPoints);
            });
          }
        } catch (e) {
          const value = parseFloat(payloadStr);
          if (!isNaN(value)) {
            setChartData(prev => {
              const newPoint = {
                time: new Date().toLocaleTimeString(),
                [topic]: value,
                fullTime: new Date()
              };
              const updated = [...prev, newPoint];
              return updated.slice(-maxChartPoints);
            });
          }
        }
      });

      setClient(mqttClient);
    } catch (err) {
      console.error('Connection failed:', err);
      setStatus('error');
    }
  }, [brokerUrl, clientId, username, password, subscriptions, client]);

  const handleDisconnect = () => {
    if (client) {
      client.end();
      setClient(null);
      setStatus('disconnected');
    }
  };

  const handlePublish = () => {
    if (client && status === 'connected') {
      client.publish(publishTopic, publishPayload);
      const newMessage: Message = {
        id: Math.random().toString(36).slice(2, 11),
        topic: publishTopic,
        payload: publishPayload,
        timestamp: new Date(),
        type: 'sent'
      };
      setMessages(prev => [newMessage, ...prev].slice(0, 100));
    }
  };

  const addSubscription = () => {
    if (newTopic && !subscriptions.find(s => s.topic === newTopic)) {
      const newSub = { topic: newTopic, color: COLORS[subscriptions.length % COLORS.length] };
      setSubscriptions([...subscriptions, newSub]);
      if (client && status === 'connected') {
        client.subscribe(newTopic);
      }
      setNewTopic('');
    }
  };

  const removeSubscription = (topic: string) => {
    setSubscriptions(subscriptions.filter(s => s.topic !== topic));
    if (client && status === 'connected') {
      client.unsubscribe(topic);
    }
  };

  return (
    <div className="flex h-screen bg-[#E4E3E0] text-[#141414] font-sans selection:bg-[#141414] selection:text-[#E4E3E0]">
      {/* Sidebar */}
      <div className="w-80 border-r border-[#141414] flex flex-col overflow-hidden">
        <div className="p-6 border-bottom border-[#141414]">
          <div className="flex items-center gap-2 mb-6">
            <Activity className="w-6 h-6" />
            <h1 className="text-xl font-bold tracking-tighter uppercase italic font-serif">MQTT.LAB</h1>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-[10px] uppercase tracking-widest opacity-50 font-mono mb-1 block">Broker URL</label>
              <input 
                type="text" 
                value={brokerUrl} 
                onChange={e => setBrokerUrl(e.target.value)}
                className="w-full bg-transparent border border-[#141414] p-2 text-xs font-mono focus:outline-none focus:bg-[#141414] focus:text-[#E4E3E0] transition-colors"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-widest opacity-50 font-mono mb-1 block">Client ID</label>
              <input 
                type="text" 
                value={clientId} 
                onChange={e => setClientId(e.target.value)}
                className="w-full bg-transparent border border-[#141414] p-2 text-xs font-mono focus:outline-none focus:bg-[#141414] focus:text-[#E4E3E0] transition-colors"
              />
            </div>
            
            <div className="flex gap-2">
              {status === 'connected' ? (
                <button 
                  onClick={handleDisconnect}
                  className="flex-1 bg-[#ef4444] text-[#E4E3E0] py-2 px-4 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
                >
                  <Square className="w-3 h-3 fill-current" /> Disconnect
                </button>
              ) : (
                <button 
                  onClick={handleConnect}
                  disabled={status === 'connecting'}
                  className="flex-1 bg-[#141414] text-[#E4E3E0] py-2 px-4 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {status === 'connecting' ? (
                    <div className="w-3 h-3 border-2 border-[#E4E3E0] border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Play className="w-3 h-3 fill-current" />
                  )}
                  {status === 'connecting' ? 'Connecting...' : 'Connect'}
                </button>
              )}
            </div>

            {error && (
              <div className="space-y-2">
                <div className="p-3 border border-[#ef4444] bg-[#ef4444]/10 text-[#ef4444] text-[10px] font-mono break-all">
                  <div className="flex items-center gap-2 mb-1 font-bold">
                    <AlertCircle className="w-3 h-3" /> ERROR
                  </div>
                  {error}
                </div>
                
                <div className="p-3 border border-amber-500 bg-amber-500/10 text-amber-700 text-[10px] leading-relaxed">
                  <p className="font-bold mb-1 uppercase tracking-wider">Self-Signed Certificate Tip:</p>
                  <p>If you are using a self-signed cert, you must manually approve it in your browser first:</p>
                  <ol className="list-decimal ml-4 mt-1 space-y-1">
                    <li>Open <a href={brokerUrl.replace('wss://', 'https://')} target="_blank" rel="noreferrer" className="underline font-bold">this link</a> in a new tab.</li>
                    <li>Click <strong>Advanced</strong> → <strong>Proceed</strong>.</li>
                    <li>Return here and refresh.</li>
                  </ol>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div>
            <div className="flex items-center justify-between mb-4">
              <label className="text-[10px] uppercase tracking-widest opacity-50 font-mono">Subscriptions</label>
              <ChartIcon className="w-3 h-3 opacity-30" />
            </div>
            
            <div className="space-y-2">
              {subscriptions.map(sub => (
                <div key={sub.topic} className="flex items-center justify-between p-2 border border-[#141414] group">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: sub.color }} />
                    <span className="text-xs font-mono truncate">{sub.topic}</span>
                  </div>
                  <button 
                    onClick={() => removeSubscription(sub.topic)}
                    className="opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3 h-3 hover:text-[#ef4444]" />
                  </button>
                </div>
              ))}
              
              <div className="flex gap-1 mt-4">
                <input 
                  type="text" 
                  placeholder="New topic..."
                  value={newTopic}
                  onChange={e => setNewTopic(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addSubscription()}
                  className="flex-1 bg-transparent border border-[#141414] p-2 text-xs font-mono focus:outline-none"
                />
                <button 
                  onClick={addSubscription}
                  className="bg-[#141414] text-[#E4E3E0] p-2 hover:opacity-90"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-4">
              <label className="text-[10px] uppercase tracking-widest opacity-50 font-mono">Publish</label>
              <Send className="w-3 h-3 opacity-30" />
            </div>
            <div className="space-y-3">
              <input 
                type="text" 
                placeholder="Topic"
                value={publishTopic}
                onChange={e => setPublishTopic(e.target.value)}
                className="w-full bg-transparent border border-[#141414] p-2 text-xs font-mono focus:outline-none"
              />
              <textarea 
                placeholder="Payload (JSON or string)"
                value={publishPayload}
                onChange={e => setPublishPayload(e.target.value)}
                rows={3}
                className="w-full bg-transparent border border-[#141414] p-2 text-xs font-mono focus:outline-none resize-none"
              />
              <button 
                onClick={handlePublish}
                disabled={status !== 'connected'}
                className="w-full bg-[#141414] text-[#E4E3E0] py-2 text-xs font-bold uppercase tracking-widest disabled:opacity-30 flex items-center justify-center gap-2"
              >
                <Send className="w-3 h-3" /> Publish
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-[#141414] bg-[#141414] text-[#E4E3E0]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {status === 'connected' ? (
                <Wifi className="w-3 h-3 text-[#10b981]" />
              ) : (
                <WifiOff className="w-3 h-3 text-[#ef4444]" />
              )}
              <span className="text-[10px] uppercase font-mono tracking-widest">
                {status}
              </span>
            </div>
            <span className="text-[10px] font-mono opacity-50">v1.0.0</span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header / Stats */}
        <div className="h-16 border-b border-[#141414] flex items-center px-8 justify-between">
          <div className="flex gap-8">
            <div>
              <span className="text-[10px] uppercase font-mono opacity-50 block">Messages</span>
              <span className="text-xl font-bold font-serif italic leading-none">{messages.length}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-mono opacity-50 block">Active Topics</span>
              <span className="text-xl font-bold font-serif italic leading-none">{subscriptions.length}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-mono opacity-50 block">Data Received</span>
              <span className="text-xl font-bold font-serif italic leading-none">
                {totalBytes > 1024 * 1024 
                  ? `${(totalBytes / (1024 * 1024)).toFixed(2)} MB` 
                  : `${(totalBytes / 1024).toFixed(1)} KB`}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-mono opacity-50 block">Throughput</span>
              <span className="text-xl font-bold font-serif italic leading-none">{msgRate.toFixed(1)} <span className="text-[10px] uppercase not-italic opacity-50">msg/s</span></span>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 px-3 py-1 border border-[#141414] rounded-full">
              <div className={`w-2 h-2 rounded-full ${status === 'connected' ? 'bg-[#10b981] animate-pulse' : 'bg-[#ef4444]'}`} />
              <span className="text-[10px] font-bold uppercase tracking-tighter">Live Stream</span>
            </div>
          </div>
        </div>

        {/* Dashboard Grid */}
        <div className="flex-1 overflow-y-auto p-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 h-full min-h-[600px]">
            {/* Chart Section */}
            <div className="flex flex-col border border-[#141414] bg-white/50 backdrop-blur-sm">
              <div className="p-4 border-b border-[#141414] flex items-center justify-between">
                <span className="text-[10px] uppercase font-mono font-bold tracking-widest">Data Visualization</span>
                <ChartIcon className="w-4 h-4" />
              </div>
              <div className="flex-1 p-4 min-h-[300px]">
                {chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <defs>
                        {subscriptions.map((sub, i) => (
                          <linearGradient key={sub.topic} id={`gradient-${i}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={sub.color} stopOpacity={0.3}/>
                            <stop offset="95%" stopColor={sub.color} stopOpacity={0}/>
                          </linearGradient>
                        ))}
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#141414" opacity={0.1} vertical={false} />
                      <XAxis 
                        dataKey="time" 
                        stroke="#141414" 
                        fontSize={10} 
                        tickLine={false} 
                        axisLine={false}
                        interval="preserveStartEnd"
                      />
                      <YAxis 
                        stroke="#141414" 
                        fontSize={10} 
                        tickLine={false} 
                        axisLine={false}
                      />
                      <Tooltip 
                        contentStyle={{ 
                          backgroundColor: '#141414', 
                          border: 'none', 
                          color: '#E4E3E0',
                          fontSize: '10px',
                          fontFamily: 'monospace'
                        }}
                        itemStyle={{ color: '#E4E3E0' }}
                      />
                      {subscriptions.map((sub, i) => (
                        <Area
                          key={sub.topic}
                          type="monotone"
                          dataKey={sub.topic}
                          stroke={sub.color}
                          fillOpacity={1}
                          fill={`url(#gradient-${i})`}
                          strokeWidth={2}
                          dot={false}
                          activeDot={{ r: 4, strokeWidth: 0 }}
                          connectNulls
                        />
                      ))}
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center opacity-20">
                    <ChartIcon className="w-12 h-12 mb-2" />
                    <p className="text-xs font-mono uppercase tracking-widest">Waiting for numeric data...</p>
                  </div>
                )}
              </div>
            </div>

            {/* Message Log */}
            <div className="flex flex-col border border-[#141414] bg-white/50 backdrop-blur-sm overflow-hidden">
              <div className="p-4 border-b border-[#141414] flex items-center justify-between">
                <span className="text-[10px] uppercase font-mono font-bold tracking-widest">Message Stream</span>
                <Terminal className="w-4 h-4" />
              </div>
              <div className="flex-1 overflow-y-auto font-mono text-[11px] p-0">
                <table className="w-full border-collapse">
                  <thead className="sticky top-0 bg-[#E4E3E0] z-10 border-b border-[#141414]">
                    <tr>
                      <th className="text-left p-2 font-serif italic font-normal opacity-50 w-20">Time</th>
                      <th className="text-left p-2 font-serif italic font-normal opacity-50 w-32">Topic</th>
                      <th className="text-left p-2 font-serif italic font-normal opacity-50">Payload</th>
                    </tr>
                  </thead>
                  <tbody>
                    <AnimatePresence initial={false}>
                      {messages.map((msg) => (
                        <motion.tr 
                          key={msg.id}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          className={`border-b border-[#141414]/10 hover:bg-[#141414] hover:text-[#E4E3E0] transition-colors group ${msg.type === 'sent' ? 'bg-blue-50/30' : ''}`}
                        >
                          <td className="p-2 opacity-50">{msg.timestamp.toLocaleTimeString([], { hour12: false })}</td>
                          <td className="p-2 font-bold truncate max-w-[120px]">{msg.topic}</td>
                          <td className="p-2 break-all font-light">
                            {msg.payload}
                            {msg.type === 'sent' && <span className="ml-2 text-[9px] uppercase font-bold text-blue-500">Sent</span>}
                          </td>
                        </motion.tr>
                      ))}
                    </AnimatePresence>
                    {messages.length === 0 && (
                      <tr>
                        <td colSpan={3} className="p-12 text-center opacity-20">
                          <MessageSquare className="w-8 h-8 mx-auto mb-2" />
                          <p className="uppercase tracking-widest">No messages yet</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
