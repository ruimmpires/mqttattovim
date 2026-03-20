import { useEffect, useState, useRef } from 'react';
import mqtt, { MqttClient } from 'mqtt';

export interface MqttDataPoint {
  timestamp: number;
  value: number;
  topic: string;
}

export interface MqttOptions {
  username?: string;
  password?: string;
  clientId?: string;
}

export const useMqtt = (brokerUrl: string, topics: string[], options?: MqttOptions) => {
  const [data, setData] = useState<Record<string, MqttDataPoint[]>>({});
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error' | 'offline'>('offline');
  const [error, setError] = useState<string | null>(null);
  const [totalBytes, setTotalBytes] = useState(0);
  const [msgRate, setMsgRate] = useState(0);
  
  const msgCountRef = useRef(0);
  const lastRateUpdateRef = useRef(Date.now());
  const clientRef = useRef<MqttClient | null>(null);
  
  // Buffer to hold latest values before flushing to state
  const bufferRef = useRef<Record<string, MqttDataPoint>>({});
  const UPDATE_INTERVAL_MS = 30000; // 30 seconds

  useEffect(() => {
    // Interval for calculating throughput rate (1s)
    const rateInterval = setInterval(() => {
      const now = Date.now();
      const elapsed = (now - lastRateUpdateRef.current) / 1000;
      if (elapsed >= 1) {
        setMsgRate(msgCountRef.current / elapsed);
        msgCountRef.current = 0;
        lastRateUpdateRef.current = now;
      }
    }, 1000);

    // Interval for flushing buffered data to UI (30s)
    const flushInterval = setInterval(() => {
      const bufferedItems = bufferRef.current;
      if (Object.keys(bufferedItems).length === 0) return;

      setData(prev => {
        const newState = { ...prev };
        Object.entries(bufferedItems).forEach(([topic, point]) => {
          const topicData = newState[topic] || [];
          newState[topic] = [...topicData, point].slice(-50);
        });
        return newState;
      });

      // Clear buffer after flush
      bufferRef.current = {};
    }, UPDATE_INTERVAL_MS);

    return () => {
      clearInterval(rateInterval);
      clearInterval(flushInterval);
    };
  }, []);

  useEffect(() => {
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
      console.error('Invalid URL construction:', e);
    }

    const clientId = options?.clientId || `ai-studio-${Math.random().toString(16).slice(2, 10)}`;
    
    setStatus('connecting');
    setError(null);

    let client: MqttClient;
    try {
      client = mqtt.connect(connectionUrl, {
        clientId,
        connectTimeout: 30000,
        reconnectPeriod: 5000,
        username: options?.username || undefined,
        password: options?.password || undefined,
        rejectUnauthorized: false,
        protocolVersion: 4 as 4, // MQTT 3.1.1
        clean: true,
        // For browser-based MQTT over WS, some brokers need the path explicitly in options
        path: new URL(connectionUrl).pathname,
      });
      clientRef.current = client;
    } catch (err) {
      console.error('Failed to initiate MQTT connection:', err);
      setError(err instanceof Error ? err.message : String(err));
      setStatus('error');
      return;
    }

    client.on('connect', () => {
      console.log('Connected to MQTT broker');
      setStatus('connected');
      setError(null);
      topics.forEach(topic => {
        console.log(`Subscribing to topic: ${topic}`);
        client.subscribe(topic);
      });
    });

    client.on('message', (topic: string, message: any) => {
      const msgStr = message.toString();
      const byteSize = new Blob([msgStr]).size;
      
      setTotalBytes(prev => prev + byteSize);
      msgCountRef.current += 1;

      const value = parseFloat(msgStr);
      
      if (!isNaN(value)) {
        // Store in buffer instead of immediate state update
        bufferRef.current[topic] = {
          timestamp: Date.now(),
          value,
          topic,
        };
      }
    });

    client.on('error', (err: any) => {
      console.error('MQTT Connection Error Detail:', err);
      const errorMessage = err.message || String(err);
      if (err.message) console.error('Error Message:', errorMessage);
      setError(errorMessage);
      setStatus('error');
    });

    client.on('offline', () => {
      console.log('MQTT client offline');
      setStatus('offline');
    });

    client.on('close', () => {
      console.log('MQTT connection closed');
    });

    return () => {
      if (clientRef.current) {
        console.log('Ending MQTT connection');
        clientRef.current.end();
      }
    };
  }, [brokerUrl, JSON.stringify(topics)]);

  return { data, status, error, totalBytes, msgRate };
};
