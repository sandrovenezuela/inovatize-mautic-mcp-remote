import type { MauticApiClient } from '../api/client.js';
import type { ToolDefinition, ToolHandler } from '../types/index.js';
import { MCP_SERVER_VERSION } from '../version.js';

interface MauticHealthResponse {
  mautic_version: string;
  php_version: string;
  database: {
    version: string | false;
    driver: string | null;
    platform: string;
  };
}

export const toolDefinitions: ToolDefinition[] = [
  {
    name: 'mautic_health',
    description: 'Get Mautic, PHP, database, and MCP server version details. Requires the Mautic Health plugin.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

export const toolHandlers: Record<string, ToolHandler> = {
  async mautic_health(client: MauticApiClient) {
    const response = await client.v1.get<MauticHealthResponse>('/health');

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              mcp_server_version: MCP_SERVER_VERSION,
              ...response.data,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
};
