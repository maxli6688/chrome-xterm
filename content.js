class XTermController {
  constructor() {
    this.terminals = new Map();
    this.commandQueue = [];
    this.isProcessing = false;
    this.init();
  }

  init() {
    this.detectTerminals();
    this.setupMutationObserver();
    this.setupMessageListener();
  }

  detectTerminals() {
    // 更精确的xterm检测
    const candidates = new Set();
    
    // 优先检测真正的xterm实例
    document.querySelectorAll('.xterm').forEach(el => {
      if (this.isValidTerminal(el)) {
        candidates.add(el);
      }
    });
    
    // 如果没找到，再检测其他可能的终端
    if (candidates.size === 0) {
      document.querySelectorAll('.terminal, [class*="xterm"], [id*="terminal"]').forEach(el => {
        if (this.isValidTerminal(el)) {
          candidates.add(el);
        }
      });
    }
    
    candidates.forEach(el => this.registerTerminal(el));
  }

  isValidTerminal(element) {
    // 检查是否是有效的终端元素
    if (!element || element.offsetWidth === 0 || element.offsetHeight === 0) {
      return false;
    }
    
    // 检查是否已经被注册过
    const existingId = element.dataset.xtermControllerId;
    if (existingId && this.terminals.has(existingId)) {
      return false;
    }
    
    // 检查是否包含终端特征
    const hasTerminalContent = element.textContent && element.textContent.length > 0;
    const hasXTermClass = element.classList.contains('xterm') || element.querySelector('.xterm-screen');
    
    return hasTerminalContent || hasXTermClass;
  }

  registerTerminal(element) {
    const terminalId = this.generateTerminalId(element);
    
    if (!this.terminals.has(terminalId)) {
      // 标记元素避免重复检测
      element.dataset.xtermControllerId = terminalId;
      
      const terminal = {
        id: terminalId,
        element: element,
        instance: this.getXTermInstance(element),
        lastOutput: '',
        commandHistory: []
      };
      
      this.terminals.set(terminalId, terminal);
      console.log(`[Content] 检测到终端: ${terminalId}`);
      
      // 监听终端输出
      this.monitorTerminalOutput(terminal);
    }
  }

  getXTermInstance(element) {
    console.log('[Content] 开始查找xterm实例');
    console.log('[Content] 元素信息:', element.tagName, element.className, element.id);
    
    // 检查元素的所有属性（包括不可枚举的）
    const allProps = [];
    for (let prop in element) {
      allProps.push(prop);
    }
    console.log('[Content] 元素所有属性:', allProps.filter(p => p.includes('term') || p.includes('xterm')));
    
    // 尝试多种方式获取xterm实例
    const possibleKeys = ['_xterm', 'terminal', '__xterm', 'xterm', '_terminal', 'xtermjs', 'term'];
    
    // 检查当前元素
    for (let key of possibleKeys) {
      if (element[key]) {
        console.log(`[Content] 在元素上找到xterm实例: ${key}`, element[key]);
        return element[key];
      }
    }
    
    // 检查canvas元素（xterm通常渲染到canvas）
    const canvas = element.querySelector('canvas');
    if (canvas) {
      console.log('[Content] 找到canvas元素:', canvas);
      for (let key of possibleKeys) {
        if (canvas[key]) {
          console.log(`[Content] 在canvas上找到xterm实例: ${key}`);
          return canvas[key];
        }
      }
    }
    
    // 检查所有子元素
    const children = element.querySelectorAll('*');
    console.log(`[Content] 检查 ${children.length} 个子元素`);
    for (let child of children) {
      for (let key of possibleKeys) {
        if (child[key] && typeof child[key] === 'object') {
          console.log(`[Content] 在子元素上找到实例: ${key}`, child[key]);
          if (child[key].write || child[key].buffer) {
            return child[key];
          }
        }
      }
    }
    
    console.log('[Content] 未找到xterm实例，返回null');
    return null;
  }

  monitorTerminalOutput(terminal) {
    console.log('[Content] 开始监控终端输出');
    console.log('[Content] 终端实例:', terminal.instance);
    
    // 方法1: 使用xterm实例的API监听
    if (terminal.instance) {
      console.log('[Content] 使用xterm实例监听');
      console.log('[Content] xterm实例属性:', Object.keys(terminal.instance));
      
      // 检查可用的API方法
      console.log('[Content] onData方法:', typeof terminal.instance.onData);
      console.log('[Content] onWriteParsed方法:', typeof terminal.instance.onWriteParsed);
      console.log('[Content] buffer属性:', terminal.instance.buffer);
      
      // 监听xterm的数据事件
      if (terminal.instance.onData) {
        console.log('[Content] 设置onData监听器');
        terminal.instance.onData(data => {
          console.log('[Content] xterm onData:', data);
        });
      } else {
        console.log('[Content] onData方法不存在');
      }
      
      // 监听xterm的写入事件
      if (terminal.instance.onWriteParsed) {
        console.log('[Content] 设置onWriteParsed监听器');
        terminal.instance.onWriteParsed(() => {
          console.log('[Content] onWriteParsed触发');
          const currentOutput = this.getXTermBuffer(terminal.instance);
          if (currentOutput !== terminal.lastOutput) {
            const newContent = currentOutput.slice(terminal.lastOutput.length);
            console.log('[Content] xterm输出变化:', JSON.stringify(newContent));
            terminal.lastOutput = currentOutput;
            this.analyzeOutput(terminal, currentOutput, newContent);
          }
        });
      } else {
        console.log('[Content] onWriteParsed方法不存在');
      }
      
      // 轮询检查xterm buffer
      console.log('[Content] 启动轮询检查');
      setInterval(() => {
        const currentOutput = this.getXTermBuffer(terminal.instance);
        console.log('[Content] 轮询检查 - 当前输出长度:', currentOutput.length);
        if (currentOutput !== terminal.lastOutput) {
          const newContent = currentOutput.slice(terminal.lastOutput.length);
          console.log('[Content] 轮询检测到xterm输出变化:', JSON.stringify(newContent));
          terminal.lastOutput = currentOutput;
          this.analyzeOutput(terminal, currentOutput, newContent);
        }
      }, 500);
    } else {
      console.log('[Content] 未xterm实例，使用DOM监听');
      // 备用方案: DOM监听
      this.fallbackDOMMonitor(terminal);
    }
  }

  async sendCommand(terminalId, command) {
    const terminal = this.terminals.get(terminalId);
    if (!terminal) {
      console.error(`终端 ${terminalId} 不存在`);
      return false;
    }

    console.log(`[Content] 尝试发送命令到 ${terminalId}: ${command}`);
    console.log('[Content] 终端实例:', terminal.instance);
    console.log('[Content] 终端元素:', terminal.element);

    try {
      let success = false;
      
      // 方法1: 使用xterm实例
      if (terminal.instance && terminal.instance.write) {
        console.log('使用xterm实例发送命令');
        terminal.instance.write(command + '\r');
        success = true;
      }
      // 方法2: 查找输入框
      else if (await this.tryInputMethod(terminal.element, command)) {
        console.log('使用输入框方法发送命令');
        success = true;
      }
      // 方法3: 模拟键盘输入
      else {
        console.log('使用键盘模拟发送命令');
        this.simulateKeyboardInput(terminal.element, command);
        success = true;
      }
      
      if (success) {
        terminal.commandHistory.push({
          command: command,
          timestamp: Date.now()
        });
      }
      
      console.log(`命令发送${success ? '成功' : '失败'}: ${command}`);
      return success;
    } catch (error) {
      console.error(`发送命令失败:`, error);
      return false;
    }
  }

  async tryInputMethod(element, command) {
    // 优先查找xterm的输入框
    console.log('[Content] 开始查找输入框');
    const xtermInput = element.querySelector('textarea.xterm-helper-textarea');
    console.log('[Content] 查找结果:', xtermInput);
    
    if (xtermInput) {
      console.log('[Content] 找到xterm输入框');
      try {
        xtermInput.focus();
        
        // 模拟键盘输入，每个字符间加延迟
        for (let i = 0; i < command.length; i++) {
          const char = command[i];
          console.log(`[Content] 发送字符: '${char}' (${char.charCodeAt(0)})`);
          if (char === ' ') {
            console.log('[Content] 检测到空格字符');
          }
          
          // 使用更精确的keyCode映射
          let keyCode;
          if (char >= 'a' && char <= 'z') {
            keyCode = char.toUpperCase().charCodeAt(0);
          } else if (char === '-') {
            keyCode = 189; // 标准的减号键码
          } else if (char === ' ') {
            keyCode = 32; // 空格键码
            console.log('[Content] 设置空格 keyCode: 32');
          } else {
            keyCode = char.charCodeAt(0);
          }
          
          // 发送keydown事件
          const keydownEvent = new KeyboardEvent('keydown', {
            key: char,
            code: this.getKeyCode(char),
            keyCode: keyCode,
            charCode: char.charCodeAt(0),
            bubbles: true,
            cancelable: true
          });
          
          console.log(`[Content] 事件详情:`, {
            key: keydownEvent.key,
            code: keydownEvent.code,
            keyCode: keydownEvent.keyCode,
            charCode: keydownEvent.charCode
          });
          
          xtermInput.dispatchEvent(keydownEvent);
          
          // 只对空格发送keypress事件
          if (char === ' ') {
            const keypressEvent = new KeyboardEvent('keypress', {
              key: char,
              keyCode: keyCode,
              charCode: char.charCodeAt(0),
              bubbles: true,
              cancelable: true
            });
            xtermInput.dispatchEvent(keypressEvent);
          }
          // 每个字符间延迟20ms
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        
        // 发送回车前稍微延迟
        await new Promise(resolve => setTimeout(resolve, 20));
        xtermInput.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Enter',
          keyCode: 13,
          charCode: 13,
          bubbles: true,
          cancelable: true
        }));
        return true;
      } catch (e) {
        console.log('[Content] xterm输入框操作失败:', e);
      }
    } else {
      console.log('[Content] 未找到xterm输入框，尝试查找其他输入框');
      // 显示所有可能的textarea
      const allTextareas = element.querySelectorAll('textarea');
      console.log('[Content] 找到的所有textarea:', allTextareas);
      allTextareas.forEach((ta, index) => {
        console.log(`[Content] textarea ${index}:`, ta.className, ta.id);
      });
    }
    
    // 备用方案：查找其他输入框
    const inputs = [
      element.querySelector('input'),
      element.querySelector('textarea'),
      element.querySelector('[contenteditable="true"]')
    ].filter(Boolean);
    
    for (let input of inputs) {
      try {
        input.focus();
        input.value = command;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        return true;
      } catch (e) {
        continue;
      }
    }
    return false;
  }
  
  getXTermBuffer(xtermInstance) {
    console.log('[Content] 尝试获取xterm buffer');
    
    try {
      // 使用xterm的buffer API获取内容
      if (xtermInstance.buffer && xtermInstance.buffer.active) {
        console.log('[Content] 使用buffer API');
        const buffer = xtermInstance.buffer.active;
        console.log('[Content] buffer长度:', buffer.length);
        let content = '';
        
        for (let i = 0; i < buffer.length; i++) {
          const line = buffer.getLine(i);
          if (line) {
            const lineText = line.translateToString(true);
            content += lineText + '\n';
          }
        }
        
        console.log('[Content] 获取到buffer内容长度:', content.length);
        return content;
      }
      
      // 备用方案: 使用selection API
      if (xtermInstance.selectAll && xtermInstance.getSelection) {
        console.log('[Content] 使用selection API');
        xtermInstance.selectAll();
        const selection = xtermInstance.getSelection();
        xtermInstance.clearSelection();
        console.log('[Content] 获取到selection内容长度:', selection.length);
        return selection;
      }
      
      console.log('[Content] 无可用的buffer或selection API');
      
    } catch (error) {
      console.log('[Content] 获取xterm buffer失败:', error);
    }
    
    return '';
  }
  
  fallbackDOMMonitor(terminal) {
    console.log('[Content] 使用DOM监听作为备用方案');
    
    // 查找多个可能的输出区域
    const outputAreas = [
      terminal.element.querySelector('.xterm-screen'),
      terminal.element.querySelector('.xterm-viewport'),
      terminal.element.querySelector('.xterm-rows'),
      terminal.element.querySelector('canvas'),
      terminal.element
    ].filter(Boolean);
    
    console.log('[Content] 找到输出区域:', outputAreas.length);
    
    outputAreas.forEach((outputArea, index) => {
      console.log(`[Content] 监控输出区域 ${index}:`, outputArea.tagName, outputArea.className);
      
      const observer = new MutationObserver(() => {
        const currentOutput = this.extractTextFromArea(outputArea);
        if (currentOutput !== terminal.lastOutput) {
          const newContent = currentOutput.slice(terminal.lastOutput.length);
          console.log('[Content] DOM监听检测到变化:', JSON.stringify(newContent));
          terminal.lastOutput = currentOutput;
          this.analyzeOutput(terminal, currentOutput, newContent);
        }
      });

      observer.observe(outputArea, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true
      });
    });
    
    // 轮询检查
    setInterval(() => {
      const currentOutput = this.extractTextFromArea(terminal.element);
      if (currentOutput !== terminal.lastOutput) {
        const newContent = currentOutput.slice(terminal.lastOutput.length);
        console.log('[Content] DOM轮询检测到变化:', JSON.stringify(newContent));
        terminal.lastOutput = currentOutput;
        this.analyzeOutput(terminal, currentOutput, newContent);
      }
    }, 1000);
  }
  
  extractTextFromArea(area) {
    // 尝试多种方式提取文本
    if (area.innerText) return area.innerText;
    if (area.textContent) return area.textContent;
    
    // 对于canvas，无法直接获取文本
    if (area.tagName === 'CANVAS') {
      return ''; // canvas内容无法直接读取
    }
    
    return '';
  }

  getKeyCode(char) {
    if (char >= 'a' && char <= 'z') {
      return `Key${char.toUpperCase()}`;
    }
    if (char >= 'A' && char <= 'Z') {
      return `Key${char}`;
    }
    if (char >= '0' && char <= '9') {
      return `Digit${char}`;
    }
    switch (char) {
      case ' ': return 'Space';
      case '-': return 'Minus';
      case '=': return 'Equal';
      case '[': return 'BracketLeft';
      case ']': return 'BracketRight';
      case ';': return 'Semicolon';
      case "'": return 'Quote';
      case ',': return 'Comma';
      case '.': return 'Period';
      case '/': return 'Slash';
      default: return 'Unidentified';
    }
  }

  simulateKeyboardInput(element, text) {
    // 尝试聚焦到可交互元素
    const focusTarget = element.querySelector('[tabindex], input, textarea') || element;
    focusTarget.focus();
    
    // 创建更真实的键盘事件
    const events = ['keydown', 'keypress', 'input', 'keyup'];
    
    // 输入每个字符
    for (let char of text) {
      events.forEach(eventType => {
        const event = new KeyboardEvent(eventType, {
          key: char,
          char: char,
          charCode: char.charCodeAt(0),
          keyCode: char.charCodeAt(0),
          bubbles: true,
          cancelable: true
        });
        focusTarget.dispatchEvent(event);
      });
    }
    
    // 发送回车
    events.forEach(eventType => {
      const enterEvent = new KeyboardEvent(eventType, {
        key: 'Enter',
        keyCode: 13,
        charCode: 13,
        bubbles: true,
        cancelable: true
      });
      focusTarget.dispatchEvent(enterEvent);
    });
  }

  analyzeOutput(terminal, fullOutput, newContent) {
    console.log('[Content] 开始分析输出');
    console.log('[Content] 完整输出:', fullOutput);
    console.log('[Content] 新增内容:', newContent);
    
    const analysis = {
      terminalId: terminal.id,
      fullOutput: fullOutput,
      newContent: newContent,
      timestamp: Date.now(),
      patterns: this.detectPatterns(newContent),
      commandResult: this.parseCommandResult(newContent, terminal.commandHistory),
      nextAction: null
    };

    console.log('[Content] 分析结果:', analysis);

    // 基于输出分析决定下一步操作
    analysis.nextAction = this.determineNextAction(analysis);
    
    if (analysis.nextAction) {
      this.queueCommand(terminal.id, analysis.nextAction);
    }

    // 发送分析结果到sidepanel
    chrome.runtime.sendMessage({
      type: 'OUTPUT_ANALYSIS',
      data: analysis
    });
  }

  detectPatterns(output) {
    const patterns = [];
    
    // 检测常见模式
    if (output.includes('$') || output.includes('#')) {
      patterns.push('SHELL_PROMPT');
    }
    
    if (output.includes('Error') || output.includes('error')) {
      patterns.push('ERROR');
    }
    
    if (output.includes('Permission denied')) {
      patterns.push('PERMISSION_DENIED');
    }
    
    if (output.includes('command not found')) {
      patterns.push('COMMAND_NOT_FOUND');
    }
    
    if (output.includes('Password:') || output.includes('password:')) {
      patterns.push('PASSWORD_PROMPT');
    }

    return patterns;
  }

  parseCommandResult(output, commandHistory) {
    const lastCommand = commandHistory[commandHistory.length - 1];
    if (!lastCommand) return null;
    
    const result = {
      command: lastCommand.command,
      output: output,
      type: 'unknown'
    };
    
    // 根据命令类型解析输出
    if (lastCommand.command.startsWith('ls')) {
      result.type = 'file_list';
      result.files = this.parseFileList(output);
    } else if (lastCommand.command === 'pwd') {
      result.type = 'current_directory';
      result.directory = output.trim();
    } else if (lastCommand.command === 'whoami') {
      result.type = 'current_user';
      result.user = output.trim();
    } else if (lastCommand.command.startsWith('ps')) {
      result.type = 'process_list';
      result.processes = this.parseProcessList(output);
    }
    
    return result;
  }
  
  parseFileList(output) {
    const lines = output.split('\n').filter(line => line.trim());
    const files = [];
    
    lines.forEach(line => {
      // 简单的文件列表解析
      const parts = line.trim().split(/\s+/);
      if (parts.length > 0 && !line.includes('total')) {
        files.push({
          name: parts[parts.length - 1],
          permissions: parts[0],
          size: parts.length > 4 ? parts[4] : null,
          rawLine: line
        });
      }
    });
    
    return files;
  }
  
  parseProcessList(output) {
    const lines = output.split('\n').filter(line => line.trim());
    const processes = [];
    
    lines.forEach((line, index) => {
      if (index === 0) return; // 跳过标题行
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 11) {
        processes.push({
          user: parts[0],
          pid: parts[1],
          cpu: parts[2],
          mem: parts[3],
          command: parts.slice(10).join(' '),
          rawLine: line
        });
      }
    });
    
    return processes;
  }

  determineNextAction(analysis) {
    const { patterns, commandResult } = analysis;
    
    // 根据模式确定下一步操作
    if (patterns.includes('ERROR')) {
      return 'echo "检测到错误，请检查上一个命令"';
    }
    
    if (patterns.includes('COMMAND_NOT_FOUND')) {
      return 'which ls'; // 测试基本命令
    }
    
    if (patterns.includes('PERMISSION_DENIED')) {
      return 'ls -la'; // 检查权限
    }
    
    // 基于命令结果的智能响应
    if (commandResult && commandResult.type === 'file_list') {
      console.log('[Content] 检测到文件列表:', commandResult.files);
    }
    
    return null;
  }

  queueCommand(terminalId, command) {
    this.commandQueue.push({ terminalId, command });
    this.processCommandQueue();
  }

  async processCommandQueue() {
    if (this.isProcessing || this.commandQueue.length === 0) return;
    
    this.isProcessing = true;
    
    while (this.commandQueue.length > 0) {
      const { terminalId, command } = this.commandQueue.shift();
      this.sendCommand(terminalId, command);
      
      // 等待命令执行
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    
    this.isProcessing = false;
  }

  setupMutationObserver() {
    const observer = new MutationObserver(() => {
      this.detectTerminals();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      switch (request.type) {
        case 'GET_TERMINALS':
          sendResponse(Array.from(this.terminals.keys()));
          break;
          
        case 'SEND_COMMAND':
          console.log('[Content] 收到SEND_COMMAND消息:', request);
          this.sendCommand(request.terminalId, request.command).then(success => {
            console.log('[Content] 命令执行结果:', success);
            sendResponse({ success });
          });
          return true; // 保持消息通道开放
          break;
          
        case 'GET_TERMINAL_INFO':
          const terminal = this.terminals.get(request.terminalId);
          sendResponse(terminal ? {
            id: terminal.id,
            lastOutput: terminal.lastOutput,
            commandHistory: terminal.commandHistory
          } : null);
          break;
      }
    });
  }

  generateTerminalId(element) {
    return `terminal_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

// 初始化控制器
const xtermController = new XTermController();