import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import type { MauticApiClient } from '../api/client.js';
import type { ToolDefinition, ToolHandler } from '../types/index.js';
import { MCP_SERVER_VERSION } from '../version.js';

export const toolDefinitions: ToolDefinition[] = [
  {
    name: 'mautic_health',
    description: 'Get the Mautic version from its API response header and the MCP server version.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

export const toolHandlers: Record<string, ToolHandler> = {
  async mautic_health(client: MauticApiClient) {
    const response = await client.v1.get('/contacts', {
      params: { limit: 1 },
    });

    const mauticVersion = response.headers['mautic-version'];

    if (typeof mauticVersion !== 'string' || !mauticVersion.trim()) {
      throw new McpError(
        ErrorCode.InternalError,
        'The Mautic API response did not include the Mautic-Version header.',
      );
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              mautic_version: mauticVersion.trim(),
              mcp_server_version: MCP_SERVER_VERSION,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
};
