#!/usr/bin/env node

/**
 * Inovatize Mautic MCP
 *
 * Supports:
 * - STDIO transport for local MCP clients
 * - Streamable HTTP transport for remote MCP clients
 * - Independent stateful sessions
 * - Bearer token authentication
 */

import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, IncomingMessage, ServerResponse } from 'node:http';

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ErrorCode,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';

import axios from 'axios';

import { MauticApiClient } from './api/client.js';
import { allToolDefinitions, dispatchTool } from './tools/index.js';
import { MCP_SERVER_VERSION } from './version.js';

// Environment variables

const MAUTIC_BASE_URL = process.env.MAUTIC_BASE_URL;
const MAUTIC_CLIENT_ID = process.env.MAUTIC_CLIENT_ID;
const MAUTIC_CLIENT_SECRET = process.env.MAUTIC_CLIENT_SECRET;
const MAUTIC_TOKEN_ENDPOINT = process.env.MAUTIC_TOKEN_ENDPOINT;

const MCP_TRANSPORT = process.env.MCP_TRANSPORT || 'stdio';
const MCP_AUTH_TOKEN = process.env.MCP_AUTH_TOKEN;

const MCP_ALLOWED_HOSTS = (
  process.env.MCP_ALLOWED_HOSTS || ''
)
  .split(',')
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean);

const MCP_ALLOWED_ORIGINS = (
  process.env.MCP_ALLOWED_ORIGINS || ''
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

const MAX_SESSIONS = Number(process.env.MCP_MAX_SESSIONS || 100);

const SESSION_IDLE_TIMEOUT_MS = Number(
  process.env.MCP_SESSION_IDLE_TIMEOUT_MS || 30 * 60 * 1000
);

const MCP_RATE_LIMIT_MAX = Number(
  process.env.MCP_RATE_LIMIT_MAX || 300
);

const MCP_RATE_LIMIT_WINDOW_MS = Number(
  process.env.MCP_RATE_LIMIT_WINDOW_MS || 60_000
);

const MCP_MAX_CONCURRENT_REQUESTS = Number(
  process.env.MCP_MAX_CONCURRENT_REQUESTS || 20
);

const MCP_MAX_CONCURRENT_PER_SESSION = Number(
  process.env.MCP_MAX_CONCURRENT_PER_SESSION || 5
);

const SESSION_CLEANUP_INTERVAL_MS = Math.min(
  60_000,
  Math.max(1_000, Math.floor(SESSION_IDLE_TIMEOUT_MS / 4))
);

const MAX_REQUEST_BODY_SIZE = 4 * 1024 * 1024;

const HTTP_HEADERS_TIMEOUT_MS = Number(
  process.env.HTTP_HEADERS_TIMEOUT_MS || 15000
);

const HTTP_REQUEST_TIMEOUT_MS = Number(
  process.env.HTTP_REQUEST_TIMEOUT_MS || 120000
);

const HTTP_KEEP_ALIVE_TIMEOUT_MS = Number(
  process.env.HTTP_KEEP_ALIVE_TIMEOUT_MS || 10000
);

const SHUTDOWN_TIMEOUT_MS = Number(
  process.env.SHUTDOWN_TIMEOUT_MS || 30000
);

// Validate configuration

if (MCP_TRANSPORT === 'http' && MCP_ALLOWED_HOSTS.length === 0) {
  throw new Error(
    'MCP_ALLOWED_HOSTS must contain at least one authorized host.'
  );
}

if (
  !MAUTIC_BASE_URL ||
  !MAUTIC_CLIENT_ID ||
  !MAUTIC_CLIENT_SECRET ||
  !MAUTIC_TOKEN_ENDPOINT
) {
  throw new Error(
    'Missing required Mautic environment variables.'
  );
}

if (!['stdio', 'http'].includes(MCP_TRANSPORT)) {
  throw new Error('MCP_TRANSPORT must be stdio or http.');
}

if (MCP_TRANSPORT === 'http' && !MCP_AUTH_TOKEN) {
  throw new Error(
    'MCP_AUTH_TOKEN is required when using HTTP transport.'
  );
}

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('Invalid PORT configuration.');
}

if (!Number.isInteger(MAX_SESSIONS) || MAX_SESSIONS < 1) {
  throw new Error('Invalid MCP_MAX_SESSIONS configuration.');
}

if (
  !Number.isSafeInteger(SESSION_IDLE_TIMEOUT_MS) ||
  SESSION_IDLE_TIMEOUT_MS < 1000
) {
  throw new Error(
    'Invalid MCP_SESSION_IDLE_TIMEOUT_MS configuration.'
  );
}

if (
  !Number.isSafeInteger(MCP_RATE_LIMIT_MAX) ||
  MCP_RATE_LIMIT_MAX < 1
) {
  throw new Error(
    'Invalid MCP_RATE_LIMIT_MAX configuration.'
  );
}

if (
  !Number.isSafeInteger(MCP_RATE_LIMIT_WINDOW_MS) ||
  MCP_RATE_LIMIT_WINDOW_MS < 1000
) {
  throw new Error(
    'Invalid MCP_RATE_LIMIT_WINDOW_MS configuration.'
  );
}

if (
  !Number.isSafeInteger(MCP_MAX_CONCURRENT_REQUESTS) ||
  MCP_MAX_CONCURRENT_REQUESTS < 1
) {
  throw new Error(
    'Invalid MCP_MAX_CONCURRENT_REQUESTS configuration.'
  );
}

if (
  !Number.isSafeInteger(MCP_MAX_CONCURRENT_PER_SESSION) ||
  MCP_MAX_CONCURRENT_PER_SESSION < 1 ||
  MCP_MAX_CONCURRENT_PER_SESSION > MCP_MAX_CONCURRENT_REQUESTS
) {
  throw new Error(
    'Invalid MCP_MAX_CONCURRENT_PER_SESSION configuration.'
  );
}

if (
  !Number.isSafeInteger(HTTP_HEADERS_TIMEOUT_MS) ||
  HTTP_HEADERS_TIMEOUT_MS < 1000
) {
  throw new Error('Invalid HTTP_HEADERS_TIMEOUT_MS configuration.');
}

if (
  !Number.isSafeInteger(HTTP_REQUEST_TIMEOUT_MS) ||
  HTTP_REQUEST_TIMEOUT_MS < 1000
) {
  throw new Error('Invalid HTTP_REQUEST_TIMEOUT_MS configuration.');
}

if (
  !Number.isSafeInteger(HTTP_KEEP_ALIVE_TIMEOUT_MS) ||
  HTTP_KEEP_ALIVE_TIMEOUT_MS < 1000
) {
  throw new Error('Invalid HTTP_KEEP_ALIVE_TIMEOUT_MS configuration.');
}

if (HTTP_HEADERS_TIMEOUT_MS > HTTP_REQUEST_TIMEOUT_MS) {
  throw new Error(
    'HTTP_HEADERS_TIMEOUT_MS cannot exceed HTTP_REQUEST_TIMEOUT_MS.'
  );
}

if (
  !Number.isSafeInteger(SHUTDOWN_TIMEOUT_MS) ||
  SHUTDOWN_TIMEOUT_MS < 1000
) {
  throw new Error('Invalid SHUTDOWN_TIMEOUT_MS configuration.');
}

// Create MCP Server

function createMauticMcpServer(): Server {

  const server = new Server(
    {
      name: 'inovatize-mautic-mcp',
      version: MCP_SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  const apiClient = new MauticApiClient({
    baseUrl: MAUTIC_BASE_URL!,
    clientId: MAUTIC_CLIENT_ID!,
    clientSecret: MAUTIC_CLIENT_SECRET!,
    tokenEndpoint: MAUTIC_TOKEN_ENDPOINT!,
  });

  server.setRequestHandler(
    ListToolsRequestSchema,
    async () => ({
      tools: allToolDefinitions,
    })
  );

  server.setRequestHandler(
    CallToolRequestSchema,
    async (request) => {

      try {

        return await dispatchTool(
          request.params.name,
          apiClient,
          request.params.arguments,
        );

      } catch (error) {

        if (error instanceof McpError) {
          throw error;
        }

        if (axios.isAxiosError(error)) {

          const message =
            MauticApiClient.extractErrorMessage(error);

          return {
            content: [
              {
                type: 'text',
                text: `Mautic API Error: ${message}`,
              },
            ],
            isError: true,
          };
        }

        throw new McpError(
          ErrorCode.InternalError,
          `Unexpected error: ${error}`
        );
      }
    }
  );

  server.onerror = (error) => {
    console.error('[MCP Error]', error);
  };

  return server;
}

// STDIO transport

async function runStdio(): Promise<void> {

  const server = createMauticMcpServer();

  const transport = new StdioServerTransport();

  await server.connect(transport);

  console.error(
    'Inovatize Mautic MCP running on STDIO.'
  );

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

// HTTP transport

interface McpSession {
  server: Server;
  transport: StreamableHTTPServerTransport;
  lastActivityAt: number;
  activeRequests: number;
  activePostRequests: number;
}

const sessions = new Map<string, McpSession>();

// Global concurrency counter

let activePostRequests = 0;

let isShuttingDown = false;

// Global rate limiter

const requestTimestamps: number[] = [];

function checkRateLimit(): number | null {

  const now = Date.now();

  const windowStart = now - MCP_RATE_LIMIT_WINDOW_MS;

  // Remove requests outside the current sliding window.
  while (
    requestTimestamps.length > 0 &&
    requestTimestamps[0] <= windowStart
  ) {
    requestTimestamps.shift();
  }

  // Check whether the limit has been reached.
  if (requestTimestamps.length >= MCP_RATE_LIMIT_MAX) {

    const retryAfter = Math.ceil(
      (
        requestTimestamps[0] +
        MCP_RATE_LIMIT_WINDOW_MS -
        now
      ) / 1000
    );

    return Math.max(1, retryAfter);
  }

  // Register the current request.
  requestTimestamps.push(now);

  return null;
}

async function processSessionRequest(
  session: McpSession,
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {

  const isPostRequest = req.method === 'POST';

  // Concurrency control applies only to POST requests.
  if (isPostRequest) {

    // Check global concurrency limit.
    if (
      activePostRequests >= MCP_MAX_CONCURRENT_REQUESTS
    ) {

      res.setHeader('Retry-After', '1');

      sendJson(res, 429, {
        error: 'Maximum concurrent requests reached.',
      });

      return;
    }

    // Check per-session concurrency limit.
    if (
      session.activePostRequests >=
      MCP_MAX_CONCURRENT_PER_SESSION
    ) {

      res.setHeader('Retry-After', '1');

      sendJson(res, 429, {
        error: 'Maximum concurrent requests for this session reached.',
      });

      return;
    }

    // Reserve concurrency slots.
    activePostRequests++;
    session.activePostRequests++;
  }

  session.lastActivityAt = Date.now();

  const tracksOpenRequest = Boolean(
    res.socket && !res.destroyed
  );

  if (tracksOpenRequest) {
    session.activeRequests++;
  }

  let requestFinished = false;

  const finishRequest = () => {

    if (!tracksOpenRequest || requestFinished) {
      return;
    }

    requestFinished = true;

    session.activeRequests = Math.max(
      0,
      session.activeRequests - 1
    );

    session.lastActivityAt = Date.now();
  };

  res.once('close', finishRequest);

  try {

    await session.transport.handleRequest(req, res);

  } catch (error) {

    res.off('close', finishRequest);

    finishRequest();

    throw error;

  } finally {

    // Release concurrency slots.
    if (isPostRequest) {

      activePostRequests = Math.max(
        0,
        activePostRequests - 1
      );

      session.activePostRequests = Math.max(
        0,
        session.activePostRequests - 1
      );
    }
  }
}

async function cleanupInactiveSessions(): Promise<void> {

  const now = Date.now();

  for (const [id, session] of sessions) {

    const idleTime = now - session.lastActivityAt;

    // Não expirar sessões com requisições em andamento.
    if (session.activeRequests > 0) {
      continue;
    }

    // A sessão ainda está dentro do tempo permitido.
    if (idleTime < SESSION_IDLE_TIMEOUT_MS) {
      continue;
    }

    // Remover a sessão da lista antes de encerrá-la.
    sessions.delete(id);

    try {

      await session.transport.close();

      console.log(
        `[MCP] Session expired due to inactivity: ${id}`
      );

    } catch (error) {

      console.error(
        `[MCP] Error closing inactive session ${id}:`,
        error
      );

    }
  }
}

function isAllowedHost(req: IncomingMessage): boolean {

  const hostHeader = req.headers.host;

  if (!hostHeader) {
    return false;
  }

  try {

    const parsed = new URL(`http://${hostHeader}`);

    if (
      parsed.username ||
      parsed.password ||
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash
    ) {
      return false;
    }

    return MCP_ALLOWED_HOSTS.includes(
      parsed.host.toLowerCase()
    );

  } catch {
    return false;
  }
}

function isAllowedOrigin(req: IncomingMessage): boolean {

  const origin = req.headers.origin;

  // Clientes MCP nativos podem não enviar Origin.
  if (!origin) {
    return true;
  }

  try {

    const parsed = new URL(origin);

    if (
      parsed.username ||
      parsed.password ||
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash
    ) {
      return false;
    }

    return MCP_ALLOWED_ORIGINS.some(
      (allowed) => parsed.origin === allowed
    );

  } catch {
    return false;
  }
}

function authenticate(req: IncomingMessage): boolean {

  const authorization = req.headers.authorization;

  if (!authorization || !authorization.startsWith('Bearer ')) {
    return false;
  }

  const receivedToken = authorization.slice(7);

  const expected = Buffer.from(MCP_AUTH_TOKEN!);
  const received = Buffer.from(receivedToken);

  if (expected.length !== received.length) {
    return false;
  }

  return timingSafeEqual(expected, received);
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  message: object
): void {

  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });

  res.end(JSON.stringify(message));
}

async function handleMcpRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {

  const sessionId = req.headers['mcp-session-id'];

  if (Array.isArray(sessionId)) {
    sendJson(res, 400, {
      error: 'Invalid session ID.',
    });
    return;
  }

  let session: McpSession | undefined;

  // Existing session

  if (sessionId) {

    session = sessions.get(sessionId);

    if (!session) {
      sendJson(res, 404, {
        error: 'Session not found.',
      });
      return;
    }

  } else {

    // New session must start with POST

    if (req.method !== 'POST') {
      sendJson(res, 400, {
        error: 'Session ID is required.',
      });
      return;
    }

    if (sessions.size >= MAX_SESSIONS) {
      sendJson(res, 503, {
        error: 'Maximum number of sessions reached.',
      });
      return;
    }

    const server = createMauticMcpServer();

    let createdSessionId: string | undefined;
    let session: McpSession;

    const transport = new StreamableHTTPServerTransport({

      sessionIdGenerator: () => randomUUID(),

      enableJsonResponse: true,

      maxRequestBodySize: MAX_REQUEST_BODY_SIZE,

      onsessioninitialized: (id) => {

        createdSessionId = id;

        sessions.set(id, session);

        console.log(`[MCP] Session initialized: ${id}`);
      },

      onsessionclosed: async (id) => {

        sessions.delete(id);

        console.log(`[MCP] Session closed: ${id}`);

        await server.close();
      },
    });

    session = {
      server,
      transport,
      lastActivityAt: Date.now(),
      activeRequests: 0,
      activePostRequests: 0,
    };

    await server.connect(transport);

    try {

      await processSessionRequest(session, req, res);

    } catch (error) {

      if (createdSessionId) {
        sessions.delete(createdSessionId);
      }

      await server.close();

      throw error;
    }

    return;
  }

  await processSessionRequest(session, req, res);
}

// HTTP server

async function runHttp(): Promise<void> {

  const httpServer = createServer(
    async (req, res) => {

      // Reject new requests during shutdown

      if (isShuttingDown) {

        res.setHeader('Connection', 'close');

        sendJson(res, 503, {
          error: 'Server is shutting down. Please retry later.',
        });

        return;
      }

      // Host validation

      if (!isAllowedHost(req)) {

        sendJson(res, 400, {
          error: 'Invalid host.',
        });

        return;
      }

      // Origin validation

      if (!isAllowedOrigin(req)) {

        sendJson(res, 403, {
          error: 'Origin not allowed.',
        });

        return;
      }

      const url = new URL(
        req.url || '/',
        `http://${req.headers.host || 'localhost'}`
      );

      // Health check

      if (url.pathname === '/health') {

        sendJson(res, 200, {
          status: 'ok',
        });

        return;
      }

      // MCP endpoint

      if (url.pathname !== '/mcp') {

        sendJson(res, 404, {
          error: 'Not found.',
        });

        return;
      }

      // Authentication

      if (!authenticate(req)) {

        res.setHeader('WWW-Authenticate', 'Bearer');

        sendJson(res, 401, {
          error: 'Unauthorized.',
        });

        return;
      }

      // Supported methods

      if (!['POST', 'GET', 'DELETE'].includes(req.method || '')) {

        res.setHeader('Allow', 'POST, GET, DELETE');

        sendJson(res, 405, {
          error: 'Method not allowed.',
        });

        return;
      }

      // Rate limiting

      const retryAfter = checkRateLimit();

      if (retryAfter !== null) {

        res.setHeader('Retry-After', String(retryAfter));

        sendJson(res, 429, {
          error: 'Too many requests. Please retry later.',
        });

        return;
      }

      try {

        await handleMcpRequest(req, res);

      } catch (error) {

        console.error('[HTTP Error]', error);

        if (!res.headersSent) {

          sendJson(res, 500, {
            error: 'Internal server error.',
          });

        } else {

          res.destroy();
        }
      }
    }
  );

  // HTTP server timeouts

  httpServer.headersTimeout = HTTP_HEADERS_TIMEOUT_MS;
  httpServer.requestTimeout = HTTP_REQUEST_TIMEOUT_MS;
  httpServer.keepAliveTimeout = HTTP_KEEP_ALIVE_TIMEOUT_MS;

  const sessionCleanupTimer = setInterval(() => {

    cleanupInactiveSessions().catch((error) => {
      console.error('[MCP] Session cleanup error:', error);
    });

  }, SESSION_CLEANUP_INTERVAL_MS);

  sessionCleanupTimer.unref();

  httpServer.listen(PORT, HOST, () => {

    console.log('-------------------------------------');
    console.log('Inovatize Mautic MCP Remote');
    console.log('-------------------------------------');
    console.log(`Transport: Streamable HTTP`);
    console.log(`Listening: ${HOST}:${PORT}`);
    console.log(`Endpoint: http://localhost:${PORT}/mcp`);
    console.log(`Health: http://localhost:${PORT}/health`);
    console.log(`Maximum sessions: ${MAX_SESSIONS}`);
    console.log(`MCP version: ${MCP_SERVER_VERSION}`);
    console.log('-------------------------------------');

  });

const shutdown = async () => {

  if (isShuttingDown) {
    console.log('[MCP] Shutdown already in progress.');
    return;
  }

  isShuttingDown = true;

  console.log('[MCP] Shutting down...');

  clearInterval(sessionCleanupTimer);

  const shutdownWork = async (): Promise<void> => {

    // Stop accepting new HTTP connections.
    const httpClosePromise = new Promise<void>((resolve, reject) => {
      httpServer.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    // Close all active MCP sessions.
    for (const [id, session] of sessions) {
      try {
        await session.server.close();
        console.log(`[MCP] Session ${id} closed.`);
      } catch (error) {
        console.error(`[MCP] Error closing session ${id}:`, error);
      }
    }

    sessions.clear();

    // Wait for HTTP connections to close.
    await httpClosePromise;
  };

  let shutdownTimer: NodeJS.Timeout | undefined;

  const timeoutPromise = new Promise<'timeout'>((resolve) => {
    shutdownTimer = setTimeout(() => {
      resolve('timeout');
    }, SHUTDOWN_TIMEOUT_MS);
  });

  const result = await Promise.race([
    shutdownWork()
      .then(() => 'complete' as const)
      .catch((error) => {
        console.error('[MCP] Shutdown error:', error);
        return 'error' as const;
      }),

    timeoutPromise,
  ]);

  if (shutdownTimer) {
    clearTimeout(shutdownTimer);
  }

  if (result === 'timeout') {
    console.error(
      '[MCP] Shutdown timeout reached. Closing remaining HTTP connections.'
    );

    httpServer.closeAllConnections();

    process.exit(1);
  }

  if (result === 'error') {
    console.error('[MCP] Shutdown completed with errors.');

    httpServer.closeAllConnections();

    process.exit(1);
  }

  console.log('[MCP] Shutdown complete.');

  process.exit(0);
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

}

// Application entry point

async function main(): Promise<void> {

  if (MCP_TRANSPORT === 'stdio') {
    await runStdio();
    return;
  }

  await runHttp();
}

main().catch((error) => {

  console.error('[Startup Error]', error);

  process.exit(1);

});
