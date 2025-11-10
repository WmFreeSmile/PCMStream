// DOM元素
const connectBtn = document.getElementById('connectBtn');
const playBtn = document.getElementById('playBtn');
const serverUrlInput = document.getElementById('serverUrl');
const connectionStatus = document.getElementById('connectionStatus');
const statusLog = document.getElementById('statusLog');
const audioVisualizer = document.getElementById('audioVisualizer');
const bufferFill = document.getElementById('bufferFill');
const bufferPercentage = document.getElementById('bufferPercentage');

const showSampleRate = document.getElementById('showSampleRate');
const showBitRate = document.getElementById('showBitRate');
const showSoundChannel = document.getElementById('showSoundChannel');

// 音频相关变量
let webSocket;
let audioContext;
let scriptProcessor;
let sourceNode;
let isPlaying = false;
let isConnected = false;

// 缓冲区管理
let audioBuffer = [];
const MAX_BUFFER_SIZE = 20; // 最大缓冲区数据包数量
const MIN_BUFFER_SIZE = 5;  // 开始播放的最小缓冲区大小
let bufferUnderrunCount = 0;

// 可视化相关
const barCount = 32;
let bars = [];
let analyser;
let dataArray;

//假定
let sampleRate = 48000;
let bitRate = 32;
let soundChannel = 2;

// serverUrlInput.value = 'ws://' + window.location.hostname + ':0000';

const xhr = new XMLHttpRequest();
// 配置请求：方法（GET/POST）、URL、是否异步
xhr.open('GET', '/api/getinfo', true);

// 设置请求头（如需要）
xhr.setRequestHeader('Content-Type', 'application/json');

// 监听响应
xhr.onreadystatechange = function() {
  if (xhr.readyState === 4) { // 4 表示请求完成
	if (xhr.status === 200) { // 200 表示成功
	  const data = JSON.parse(xhr.responseText);
	  
	  serverUrlInput.value = 'ws://' + window.location.hostname + ':' + data.port.toString();
	  
	  sampleRate = data.sampling_rate;
	  bitRate = data.bit_rate;
	  soundChannel = data.sound_channel;
	  
	  showSampleRate.innerHTML = sampleRate.toString() + ' Hz';
	  showBitRate.innerHTML = bitRate.toString() + ' 位';
	  
	  switch (soundChannel) {
		case 1:
			showSoundChannel.innerHTML = '单声道';
			break;
		case 2:
			showSoundChannel = '双声道';
			break;
	  }
	  
	  //console.log('响应数据：', data);
	} else {
	  console.error('请求失败，状态码：', xhr.status);
	}
  }
};



// 发送请求（POST 需传参）
xhr.send(); // GET 无参数，POST 传 JSON.stringify(data)

// 初始化可视化
function initVisualizer() {
  audioVisualizer.innerHTML = '';
  bars = [];
  
  for (let i = 0; i < barCount; i++) {
	const barContainer = document.createElement('div');
	barContainer.className = 'flex flex-col items-center justify-end h-full flex-1';
	
	const bar = document.createElement('div');
	bar.className = 'visualizer-bar rounded-t w-3/4';
	bar.style.height = '5%';
	
	barContainer.appendChild(bar);
	audioVisualizer.appendChild(barContainer);
	bars.push(bar);
  }
}

// 更新可视化
function updateVisualizer() {
  if (!analyser || !isPlaying) return;
  
  dataArray = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(dataArray);
  
  for (let i = 0; i < bars.length; i++) {
	const value = dataArray[i * Math.floor(dataArray.length / bars.length)] || 0;
	const height = Math.max(5, (value / 255) * 100);
	bars[i].style.height = `${height}%`;
	
	// 动态颜色
	const hue = (value / 255) * 120; // 从绿色(0)到红色(120)
	bars[i].style.background = `linear-gradient(to top, hsl(${hue}, 70%, 50%), hsl(${hue}, 90%, 70%))`;
  }
  
  if (isPlaying) {
	requestAnimationFrame(updateVisualizer);
  }
}

// 更新缓冲区指示器
function updateBufferIndicator() {
  const bufferLevel = Math.min(audioBuffer.length / MAX_BUFFER_SIZE, 1);
  const percentage = Math.round(bufferLevel * 100);
  
  bufferFill.style.width = `${percentage}%`;
  bufferPercentage.textContent = `${percentage}%`;
  
  // 根据缓冲区级别改变颜色
  if (bufferLevel < 0.2) {
	bufferFill.style.background = 'linear-gradient(to right, #ef4444, #f87171)';
  } else if (bufferLevel < 0.5) {
	bufferFill.style.background = 'linear-gradient(to right, #f59e0b, #fbbf24)';
  } else {
	bufferFill.style.background = 'linear-gradient(to right, #10b981, #34d399)';
  }
}

// 记录日志
function log(message, isError = false) {
  const logEntry = document.createElement('p');
  logEntry.className = isError ? 'text-red-500' : '';
  logEntry.innerHTML = `<span class="text-gray-500 dark:text-gray-400">[${new Date().toLocaleTimeString()}]</span> ${message}`;
  
  statusLog.appendChild(logEntry);
  statusLog.scrollTop = statusLog.scrollHeight;
  
  // 限制日志数量
  if (statusLog.children.length > 50) {
	statusLog.removeChild(statusLog.firstChild);
  }
}

// 更新连接状态
function updateConnectionStatus(connected) {
  isConnected = connected;
  if (connected) {
	connectionStatus.innerHTML = '<span class="w-2 h-2 bg-green-500 rounded-full mr-2"></span>已连接';
	connectionStatus.className = 'inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300';
	connectBtn.innerHTML = '<i class="fa fa-disconnect mr-1"></i>断开';
	connectBtn.className = 'bg-danger hover:bg-red-600 text-white px-6 py-2 rounded-r-lg button-hover font-medium';
	playBtn.disabled = false;
	log('已成功连接到服务器');
  } else {
	connectionStatus.innerHTML = '<span class="w-2 h-2 bg-yellow-500 rounded-full mr-2"></span>未连接';
	connectionStatus.className = 'inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300';
	connectBtn.innerHTML = '<i class="fa fa-connectdevelop mr-1"></i>连接';
	connectBtn.className = 'bg-primary hover:bg-blue-600 text-white px-6 py-2 rounded-r-lg button-hover font-medium';
	playBtn.disabled = true;
	stopPlayback();
  }
}

// 更新播放状态
function updatePlaybackStatus(playing) {
  isPlaying = playing;
  if (playing) {
	playBtn.innerHTML = '<i class="fa fa-stop mr-1"></i>停止';
	playBtn.className = 'bg-danger hover:bg-red-600 text-white px-6 py-2 rounded-lg button-hover font-medium';
	log('开始播放音频');
	
	// 开始可视化
	requestAnimationFrame(updateVisualizer);
  } else {
	playBtn.innerHTML = '<i class="fa fa-play mr-1"></i>播放';
	playBtn.className = 'bg-secondary hover:bg-green-600 text-white px-6 py-2 rounded-lg button-hover font-medium';
	log('已停止播放音频');
	
	// 重置可视化
	initVisualizer();
  }
}

// 连接到WebSocket服务器
function connect() {
  if (isConnected) {
	disconnect();
	return;
  }
  
  const serverUrl = serverUrlInput.value.trim();
  if (!serverUrl) {
	log('请输入服务器地址', true);
	return;
  }
  
  log(`正在连接到 ${serverUrl}...`);
  
  try {
	webSocket = new WebSocket(serverUrl);
	
	webSocket.binaryType = 'arraybuffer';
	
	webSocket.onopen = () => {
	  updateConnectionStatus(true);
	  initAudioContext();
	  initVisualizer();
	};
	
	webSocket.onmessage = (event) => {
	  if (event.data instanceof ArrayBuffer) {
		// 控制缓冲区大小，防止内存无限增长
		if (audioBuffer.length < MAX_BUFFER_SIZE) {
		  audioBuffer.push(event.data);
		  updateBufferIndicator();
		  
		  // 如果缓冲区有足够数据且未播放，自动开始播放
		  if (!isPlaying && audioBuffer.length >= MIN_BUFFER_SIZE) {
			startPlayback();
		  }
		} else {
		  log('缓冲区已满，丢弃数据包', true);
		}
	  }
	};
	
	webSocket.onerror = (error) => {
	  log(`WebSocket错误: ${error}`, true);
	};
	
	webSocket.onclose = (event) => {
	  log(`连接已关闭 (代码: ${event.code}, 原因: ${event.reason || '无'})`);
	  updateConnectionStatus(false);
	};
  } catch (error) {
	log(`连接失败: ${error.message}`, true);
  }
}

// 断开连接
function disconnect() {
  if (webSocket) {
	webSocket.close();
	webSocket = null;
  }
  updateConnectionStatus(false);
  audioBuffer = [];
  updateBufferIndicator();
}

// 初始化音频上下文
function initAudioContext() {
  try {
	// 关闭可能存在的旧上下文
	if (audioContext) {
	  audioContext.close().catch(() => {});
	}
	
	// 创建新的音频上下文
	audioContext = new (window.AudioContext || window.webkitAudioContext)({
	  sampleRate: sampleRate
	});
	
	// 创建分析器用于可视化
	analyser = audioContext.createAnalyser();
	analyser.fftSize = 256;
	analyser.smoothingTimeConstant = 0.8;
	
	log('音频上下文已初始化');
  } catch (error) {
	log(`初始化音频上下文失败: ${error.message}`, true);
  }
}

// 开始播放
function startPlayback() {
  if (!audioContext) {
	initAudioContext();
  }
  
  // 确保音频上下文已 resume (浏览器自动暂停策略)
  if (audioContext.state === 'suspended') {
	audioContext.resume();
  }
  
  // 如果缓冲区数据不足，等待更多数据
  if (audioBuffer.length < MIN_BUFFER_SIZE) {
	log(`缓冲区数据不足，需要至少 ${MIN_BUFFER_SIZE} 个数据包，当前只有 ${audioBuffer.length} 个`);
	return;
  }
  
  // 创建脚本处理器节点处理音频数据
  const bufferSize = 4096; // 减少缓冲区大小以提高响应性
  scriptProcessor = audioContext.createScriptProcessor(bufferSize, 0, 2); // 双声道输出
  
  // 连接音频节点
  scriptProcessor.connect(analyser);
  analyser.connect(audioContext.destination);
  
  // 处理音频数据的回调
  scriptProcessor.onaudioprocess = (event) => {
	const outputBuffer = event.outputBuffer;
	const leftChannel = outputBuffer.getChannelData(0);
	const rightChannel = outputBuffer.getChannelData(1);
	const length = leftChannel.length;
	
	let dataProcessed = 0;
	
	// 从缓冲区填充音频数据
	while (dataProcessed < length && audioBuffer.length > 0) {
	  const chunk = audioBuffer.shift();
	  let float32Array;
	  
	  switch (bitRate) {
		case 32:
		  float32Array = new Float32Array(chunk);
		  break;
		case 16:
		  const int16Array = new Int16Array(chunk);
		  float32Array = new Float32Array(int16Array.length);
		  for (let i = 0; i < int16Array.length; i++) {
			float32Array[i] = int16Array[i] / 32768.0;
		  }
		  break;
		case 8:
		  const uint8Array = new Uint8Array(chunk);
		  float32Array = new Float32Array(uint8Array.length);
		  for (let i = 0; i < uint8Array.length; i++) {
			// 将8位无符号转换为有符号浮点数 (-1.0 到 1.0)
			float32Array[i] = (uint8Array[i] - 128) / 128.0;
		  }
		  break;
	  }
	  
	  // 计算可以处理的样本数量
	  const samplesToProcess = Math.min(float32Array.length / soundChannel, length - dataProcessed);
	  
	  // 填充左右声道 (双声道)
	  for (let i = 0; i < samplesToProcess * soundChannel; i += soundChannel) {
		leftChannel[dataProcessed + i/soundChannel] = float32Array[i] || 0;
		rightChannel[dataProcessed + i/soundChannel] = float32Array[i + (soundChannel - 1)] || 0;
	  }
	  
	  dataProcessed += samplesToProcess;
	  
	  // 如果当前数据包已用完但还有剩余样本，将剩余部分放回缓冲区开头
	  if (samplesToProcess < float32Array.length / soundChannel) {
		const remainingSamples = float32Array.length - samplesToProcess * soundChannel;
		const remainingArray = new Float32Array(remainingSamples);
		for (let i = 0; i < remainingSamples; i++) {
		  remainingArray[i] = float32Array[samplesToProcess * soundChannel + i];
		}
		
		switch (bitRate) {
		  case 32:
			audioBuffer.unshift(remainingArray.buffer);
			break;
		  case 16:
			// 将浮点数转换回16位整数以便存储
			const remainingInt16Array = new Int16Array(remainingSamples);
			for (let i = 0; i < remainingSamples; i++) {
			  remainingInt16Array[i] = Math.max(-32768, Math.min(32767, remainingArray[i] * 32768));
			}
			audioBuffer.unshift(remainingInt16Array.buffer);
			break;
		  case 8:
			// 将浮点数转换回8位无符号整数
			const remainingUint8Array = new Uint8Array(remainingSamples);
			for (let i = 0; i < remainingSamples; i++) {
			  remainingUint8Array[i] = Math.max(0, Math.min(255, Math.round(remainingArray[i] * 128 + 128)));
			}
			audioBuffer.unshift(remainingUint8Array.buffer);
			break;
		}
		
		break;
	  }
	}
	
	// 如果数据不足，记录缓冲区欠载
	if (dataProcessed < length) {
	  bufferUnderrunCount++;
	  
	  // 用静音填充剩余部分
	  for (let i = dataProcessed; i < length; i++) {
		leftChannel[i] = 0;
		rightChannel[i] = 0;
	  }
	  
	  // 每10次欠载记录一次日志，避免日志过多
	  if (bufferUnderrunCount % 10 === 1) {
		log(`音频缓冲区欠载 (${bufferUnderrunCount}次)`);
	  }
	  
	  // 如果连续欠载太多，停止播放
	  if (bufferUnderrunCount > 50) {
		log('连续缓冲区欠载过多，停止播放', true);
		stopPlayback();
	  }
	} else {
	  // 重置欠载计数
	  bufferUnderrunCount = 0;
	}
	
	// 更新缓冲区指示器
	updateBufferIndicator();
  };
  
  updatePlaybackStatus(true);
}

// 停止播放
function stopPlayback() {
  if (scriptProcessor) {
	scriptProcessor.disconnect();
	scriptProcessor.onaudioprocess = null;
	scriptProcessor = null;
  }
  
  // 重置欠载计数
  bufferUnderrunCount = 0;
  
  updatePlaybackStatus(false);
}

// 事件监听
connectBtn.addEventListener('click', connect);
playBtn.addEventListener('click', () => {
  if (isPlaying) {
	stopPlayback();
  } else {
	startPlayback();
  }
});

// 初始化
window.addEventListener('load', () => {
  log('播放器已准备就绪');
  initVisualizer();
});

// 处理页面关闭
window.addEventListener('beforeunload', () => {
  if (isConnected) {
	disconnect();
  }
});