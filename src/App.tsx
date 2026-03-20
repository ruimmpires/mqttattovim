import React, { useMemo } from 'react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Legend 
} from 'recharts';
import { 
  Thermometer, 
  Droplets, 
  Waves, 
  Activity, 
  Wifi, 
  WifiOff, 
  AlertCircle,
  Home,
  Cloud
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMqtt } from './hooks/useMqtt';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const BROKER_URL = (import.meta as any).env.VITE_MQTT_BROKER_URL || 'wss://g0mesp1res.dynip.sapo.pt:8884';
const MQTT_USER = (import.meta as any).env.VITE_MQTT_USERNAME;
const MQTT_PASS = (import.meta as any).env.VITE_MQTT_PASSWORD;

const TOPICS = {
  water: {
    shower: 'home/watertemp/1/tx',
    solar: 'home/watertemp/2'
  },
  air: {
    exterior: 'home/temp/1/tx',
    interior: 'home/temp/2'
  },
  humidity: {
    exterior: 'home/hum/1/tx',
    interior: 'home/hum/2'
  }
};

const ALL_TOPICS = [
  TOPICS.water.shower,
  TOPICS.water.solar,
  TOPICS.air.exterior,
  TOPICS.air.interior,
  TOPICS.humidity.exterior,
  TOPICS.humidity.interior
];

const CustomTooltip = ({ active, payload, label, unit }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white/90 backdrop-blur-sm p-3 border border-zinc-200 rounded-lg shadow-lg">
        <p className="text-[10px] font-mono text-zinc-500 mb-1">
          {new Date(label).toLocaleTimeString()}
        </p>
        {payload.map((entry: any, index: number) => (
          <div key={index} className="flex items-center gap-2">
            <div 
              className="w-2 h-2 rounded-full" 
              style={{ backgroundColor: entry.color }} 
            />
            <span className="text-xs font-medium text-zinc-900">
              {entry.name}: {entry.value.toFixed(1)}{unit}
            </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

interface ChartCardProps {
  title: string;
  icon: React.ReactNode;
  unit: string;
  data1: any[];
  data2: any[];
  name1: string;
  name2: string;
  color1: string;
  color2: string;
}

const ChartCard = ({ 
  title, 
  icon, 
  unit, 
  data1, 
  data2, 
  name1, 
  name2, 
  color1, 
  color2 
}: ChartCardProps) => {
  const combinedData = useMemo(() => {
    const timestamps = Array.from(new Set([
      ...data1.map(d => d.timestamp),
      ...data2.map(d => d.timestamp)
    ])).sort();

    return timestamps.map(ts => {
      const d1 = data1.find(d => d.timestamp === ts);
      const d2 = data2.find(d => d.timestamp === ts);
      return {
        timestamp: ts,
        [name1]: d1?.value,
        [name2]: d2?.value
      };
    });
  }, [data1, data2, name1, name2]);

  const latest1 = data1[data1.length - 1]?.value;
  const latest2 = data2[data2.length - 1]?.value;

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 flex flex-col gap-6"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-white rounded-lg border border-zinc-200">
            {icon}
          </div>
          <h3 className="font-serif italic text-lg text-zinc-900">{title}</h3>
        </div>
        <div className="flex gap-4">
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">{name1}</p>
            <p className="text-xl font-mono font-medium text-zinc-900">
              {latest1 !== undefined ? `${latest1.toFixed(1)}${unit}` : '--'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">{name2}</p>
            <p className="text-xl font-mono font-medium text-zinc-900">
              {latest2 !== undefined ? `${latest2.toFixed(1)}${unit}` : '--'}
            </p>
          </div>
        </div>
      </div>

      <div className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={combinedData}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
            <XAxis 
              dataKey="timestamp" 
              hide 
              type="number" 
              domain={['dataMin', 'dataMax']} 
            />
            <YAxis 
              orientation="right"
              tick={{ fontSize: 10, fill: '#71717a', fontFamily: 'monospace' }}
              axisLine={false}
              tickLine={false}
              unit={unit}
            />
            <Tooltip content={<CustomTooltip unit={unit} />} />
            <Legend 
              verticalAlign="top" 
              align="right" 
              iconType="circle"
              wrapperStyle={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.05em', paddingBottom: '20px' }}
            />
            <Line 
              type="monotone" 
              dataKey={name1} 
              stroke={color1} 
              strokeWidth={2} 
              dot={false} 
              activeDot={{ r: 4, strokeWidth: 0 }}
              name={name1}
              connectNulls
            />
            <Line 
              type="monotone" 
              dataKey={name2} 
              stroke={color2} 
              strokeWidth={2} 
              dot={false} 
              activeDot={{ r: 4, strokeWidth: 0 }}
              name={name2}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </motion.div>
  );
};

export default function App() {
  const clientId = useMemo(() => `ai-studio-web-${Math.random().toString(16).slice(2, 6)}`, []);

  const { data, status, error: mqttError, totalBytes, msgRate } = useMqtt(BROKER_URL, ALL_TOPICS, {
    username: MQTT_USER,
    password: MQTT_PASS,
    clientId
  });

  return (
    <div className="min-h-screen bg-[#E4E3E0] text-zinc-900 p-4 md:p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-900/10 pb-8">
          <div className="flex gap-8 items-end">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Activity className="w-4 h-4 text-zinc-500" />
                <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-zinc-500">System Monitor</span>
              </div>
              <h1 className="text-5xl md:text-7xl font-serif italic tracking-tighter leading-none">
                MQTTatTovim
              </h1>
            </div>
            
            <div className="hidden lg:flex gap-8 border-l border-zinc-900/10 pl-8 pb-1">
              <div>
                <span className="text-[10px] uppercase font-mono opacity-50 block">Data</span>
                <span className="text-xl font-bold font-serif italic leading-none">
                  {totalBytes > 1024 * 1024 
                    ? `${(totalBytes / (1024 * 1024)).toFixed(2)} MB` 
                    : `${(totalBytes / 1024).toFixed(1)} KB`}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-mono opacity-50 block">Rate</span>
                <span className="text-xl font-bold font-serif italic leading-none">
                  {msgRate.toFixed(1)} <span className="text-[10px] uppercase not-italic opacity-50">msg/s</span>
                </span>
              </div>
            </div>
          </div>
          
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-4">
              <div className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-full border text-[10px] font-mono uppercase tracking-wider",
                status === 'connected' ? "bg-emerald-50 border-emerald-200 text-emerald-700" :
                status === 'connecting' ? "bg-amber-50 border-amber-200 text-amber-700 animate-pulse" :
                "bg-rose-50 border-rose-200 text-rose-700"
              )}>
                {status === 'connected' ? <Wifi className="w-3 h-3" /> : 
                 status === 'connecting' ? <Activity className="w-3 h-3" /> : 
                 <WifiOff className="w-3 h-3" />}
                {status}
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-widest text-zinc-500 font-medium">Broker</p>
                <p className="text-xs font-mono">{BROKER_URL}</p>
              </div>
            </div>
            <div className="flex gap-3 text-[9px] font-mono text-zinc-500 uppercase tracking-wider">
              <span>ID: {clientId}</span>
              <span className={cn(status === 'connected' ? "text-emerald-600 font-bold" : "text-amber-600 font-bold")}>
                Auth: {MQTT_USER ? 'Enabled' : 'Disabled'}
              </span>
            </div>
          </div>
        </header>

        {status === 'error' && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center gap-3 text-rose-800 text-sm">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <div className="space-y-2">
              <p className="font-bold">
                {mqttError?.includes('Not authorized') ? 'Authentication Failed' : 'Connection Error'}
              </p>
              <p className="font-mono text-xs bg-rose-100 p-2 rounded">
                {mqttError || 'Unknown connection error'}
              </p>
              <div className="space-y-2">
                <p>
                  The broker at <code className="bg-rose-100 px-1 rounded">g0mesp1res.dynip.sapo.pt</code> rejected the connection.
                </p>
                <ul className="list-disc ml-5 space-y-1 text-xs opacity-90">
                  {mqttError?.includes('Not authorized') && (
                    <>
                      <li><strong>Check Credentials:</strong> Your username or password might be incorrect.</li>
                      <li><strong>Mosquitto Config:</strong> Ensure the user <code>{MQTT_USER}</code> exists in your <code>mosquitto.passwd</code> file.</li>
                      <li><strong>Restart Broker:</strong> Run <code>sudo systemctl restart mosquitto</code> after changing credentials.</li>
                    </>
                  )}
                  {!MQTT_USER && (
                    <li><strong>Missing Secrets:</strong> Please add <code>VITE_MQTT_USERNAME</code> and <code>VITE_MQTT_PASSWORD</code> to AI Studio Secrets.</li>
                  )}
                  <li><strong>Self-Signed Cert:</strong> If you haven't already, <a href={BROKER_URL.replace('wss://', 'https://')} target="_blank" rel="noreferrer" className="underline font-bold">click here</a> and select "Proceed" to trust your certificate.</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Dashboard Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Water Temperature */}
          <ChartCard 
            title="Water Temperature"
            icon={<Waves className="w-5 h-5 text-blue-500" />}
            unit="°C"
            data1={data[TOPICS.water.shower] || []}
            data2={data[TOPICS.water.solar] || []}
            name1="Shower"
            name2="Solar"
            color1="#3b82f6"
            color2="#f59e0b"
          />

          {/* Air Temperature */}
          <ChartCard 
            title="Air Temperature"
            icon={<Thermometer className="w-5 h-5 text-rose-500" />}
            unit="°C"
            data1={data[TOPICS.air.exterior] || []}
            data2={data[TOPICS.air.interior] || []}
            name1="Exterior"
            name2="Interior"
            color1="#ef4444"
            color2="#10b981"
          />

          {/* Humidity */}
          <ChartCard 
            title="Humidity"
            icon={<Droplets className="w-5 h-5 text-indigo-500" />}
            unit="%"
            data1={data[TOPICS.humidity.exterior] || []}
            data2={data[TOPICS.humidity.interior] || []}
            name1="Exterior"
            name2="Interior"
            color1="#6366f1"
            color2="#8b5cf6"
          />

          {/* System Info / Summary */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-zinc-900 text-white rounded-2xl p-8 flex flex-col justify-between"
          >
            <div className="space-y-4">
              <h3 className="font-serif italic text-2xl text-zinc-300">Environment Overview</h3>
              <p className="text-zinc-400 text-sm leading-relaxed max-w-md">
                Real-time monitoring of home environmental metrics. Data is streamed via MQTT protocol 
                and visualized with high-precision time-series analysis.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 mt-8">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-zinc-500">
                  <Cloud className="w-3 h-3" />
                  <span className="text-[10px] uppercase tracking-widest font-bold">Exterior Avg</span>
                </div>
                <p className="text-3xl font-mono font-light">
                  {data[TOPICS.air.exterior]?.length ? 
                    `${(data[TOPICS.air.exterior].reduce((acc, d) => acc + d.value, 0) / data[TOPICS.air.exterior].length).toFixed(1)}°C` 
                    : '--'}
                </p>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-zinc-500">
                  <Home className="w-3 h-3" />
                  <span className="text-[10px] uppercase tracking-widest font-bold">Interior Avg</span>
                </div>
                <p className="text-3xl font-mono font-light">
                  {data[TOPICS.air.interior]?.length ? 
                    `${(data[TOPICS.air.interior].reduce((acc, d) => acc + d.value, 0) / data[TOPICS.air.interior].length).toFixed(1)}°C` 
                    : '--'}
                </p>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Footer */}
        <footer className="pt-12 border-t border-zinc-900/10 flex flex-col md:flex-row justify-between items-center gap-4 text-[10px] uppercase tracking-[0.2em] font-bold text-zinc-500">
          <p>© 2026 MQTTatTovim Systems</p>
          <div className="flex gap-8">
            <span>Live Data Stream</span>
            <span>Precision Monitoring</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
