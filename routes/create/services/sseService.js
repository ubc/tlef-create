/**
 * Server-Sent Events (SSE) Service
 * Handles real-time streaming of question generation progress
 */

import { EventEmitter } from 'events';

class SSEService extends EventEmitter {
  constructor() {
    super();
    this.clients = new Map(); // sessionId -> response object
    this.sessions = new Map(); // sessionId -> session info
    this.sessionOwners = new Map(); // retain ownership across reconnects
  }

  claimSession(sessionId, userId) {
    if (!/^[a-zA-Z0-9-]{10,120}$/.test(sessionId || '') || !userId) {
      throw Object.assign(new Error('Invalid streaming session.'), { status: 400, code: 'INVALID_STREAMING_SESSION' });
    }
    const now = Date.now();
    for (const [id, owner] of this.sessionOwners) {
      if (owner.expiresAt < now && !this.clients.has(id)) this.sessionOwners.delete(id);
    }
    const owner = this.sessionOwners.get(sessionId);
    if (owner && owner.userId !== String(userId)) {
      throw Object.assign(new Error('This streaming session belongs to another user.'), { status: 403, code: 'SSE_SESSION_FORBIDDEN' });
    }
    this.sessionOwners.set(sessionId, { userId: String(userId), expiresAt: now + 2 * 60 * 60 * 1000 });
    return true;
  }

  /**
   * Add SSE client connection
   */
  addClient(sessionId, res, metadata = {}) {
    if (metadata.userId) this.claimSession(sessionId, metadata.userId);
    console.log(`[SSE] Client connected: ${sessionId}`);

    // Store client response object
    this.clients.set(sessionId, res);
    this.sessions.set(sessionId, {
      connectedAt: new Date(),
      metadata,
      status: 'connected'
    });

    // Get the request object to access origin header
    const req = res.req;
    const origin = req.headers.origin || req.headers.referer;

    // Setup SSE headers with proper CORS for credentials
    const headers = {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Headers': 'Cache-Control'
    };

    // Set CORS headers for credentials support
    if (origin) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Credentials'] = 'true';
    } else {
      // Fallback for same-origin requests
      headers['Access-Control-Allow-Origin'] = '*';
    }

    res.writeHead(200, headers);
    
    // Flush headers immediately
    if (res.flushHeaders) {
      res.flushHeaders();
    }

    // Send initial connection message
    this.sendToClient(sessionId, 'connected', {
      message: 'SSE connection established',
      sessionId,
      timestamp: new Date().toISOString()
    });

    // Handle client disconnect
    res.on('close', () => {
      console.log(`[SSE] Client disconnected: ${sessionId}`);
      if (this.clients.get(sessionId) === res) this.removeClient(sessionId);
    });

    res.on('error', (error) => {
      console.error(`[SSE] Client error for ${sessionId}:`, error);
      if (this.clients.get(sessionId) === res) this.removeClient(sessionId);
    });

    return sessionId;
  }

  /**
   * Remove SSE client
   */
  removeClient(sessionId) {
    this.clients.delete(sessionId);
    this.sessions.delete(sessionId);
    console.log(`[SSE] Removed client: ${sessionId}`);
  }

  /**
   * Send data to specific client
   */
  sendToClient(sessionId, eventType, data) {
    const client = this.clients.get(sessionId);
    if (!client) {
      console.warn(`[SSE] No client found for session: ${sessionId}`);
      return false;
    }

    try {
      // Clean the data to remove undefined values
      const cleanData = JSON.parse(JSON.stringify(data || {}));
      const sseData = `event: ${eventType}\ndata: ${JSON.stringify(cleanData)}\n\n`;
      client.write(sseData);
      
      // Force flush the response buffer to ensure data is sent immediately
      if (client.flush) {
        client.flush();
      }
      
      return true;
    } catch {
      // Stream payloads and exception messages may contain course text or a
      // complete narration. A disconnected response needs only a delivery
      // diagnosis; never copy its payload into server logs.
      console.error(`[SSE] Failed to send to client ${sessionId}:`, {
        eventType: /^[a-z-]{1,40}$/u.test(eventType) ? eventType : 'unknown', reason: 'delivery-failed'
      });
      this.removeClient(sessionId);
      return false;
    }
  }

  /**
   * Broadcast to all clients
   */
  broadcast(eventType, data) {
    let successCount = 0;
    for (const sessionId of this.clients.keys()) {
      if (this.sendToClient(sessionId, eventType, data)) {
        successCount++;
      }
    }
    console.log(`[SSE] Broadcasted to ${successCount}/${this.clients.size} clients`);
    return successCount;
  }

  /**
   * Stream question generation progress
   */
  streamQuestionProgress(sessionId, questionId, progressData) {
    return this.sendToClient(sessionId, 'question-progress', {
      questionId,
      type: 'progress',
      data: progressData,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Stream LLM text chunks
   */
  streamTextChunk(sessionId, questionId, textChunk, metadata = {}) {
    return this.sendToClient(sessionId, 'text-chunk', {
      questionId,
      type: 'text-chunk',
      chunk: textChunk,
      metadata,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Clear a streamed draft before a validation retry starts.
   */
  streamTextReset(sessionId, questionId, metadata = {}) {
    return this.sendToClient(sessionId, 'text-reset', {
      questionId,
      type: 'text-reset',
      metadata,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Notify question completion
   */
  notifyQuestionComplete(sessionId, questionId, questionData) {
    return this.sendToClient(sessionId, 'question-complete', {
      questionId,
      type: 'complete',
      question: questionData,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Notify generation batch started
   */
  notifyBatchStarted(sessionId, batchInfo) {
    return this.sendToClient(sessionId, 'batch-started', {
      type: 'batch-started',
      ...batchInfo,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Notify generation batch completed
   */
  notifyBatchComplete(sessionId, summary) {
    return this.sendToClient(sessionId, 'batch-complete', {
      type: 'batch-complete',
      summary,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Send error notification
   */
  emitError(sessionId, questionId, errorMessage, errorType = 'generation-error') {
    return this.sendToClient(sessionId, 'error', {
      questionId,
      type: 'error',
      errorType,
      message: errorMessage,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Send heartbeat to keep connection alive
   */
  sendHeartbeat(sessionId) {
    return this.sendToClient(sessionId, 'heartbeat', {
      type: 'heartbeat',
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Get active sessions info
   */
  getActiveSessionsInfo() {
    const sessions = [];
    for (const [sessionId, sessionInfo] of this.sessions.entries()) {
      sessions.push({
        sessionId,
        ...sessionInfo,
        hasActiveConnection: this.clients.has(sessionId)
      });
    }
    return sessions;
  }

  /**
   * Start heartbeat interval to keep connections alive
   */
  startHeartbeat(intervalMs = 30000) {
    setInterval(() => {
      for (const sessionId of this.clients.keys()) {
        this.sendHeartbeat(sessionId);
      }
    }, intervalMs);
    
    console.log(`[SSE] Heartbeat started (${intervalMs}ms interval)`);
  }
}

// Create singleton instance
const sseService = new SSEService();

export default sseService;
