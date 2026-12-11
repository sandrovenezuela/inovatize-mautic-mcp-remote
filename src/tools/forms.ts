import type { MauticApiClient } from '../api/client.js';
import type { ToolDefinition, ToolHandler } from '../types/index.js';

const formPayloadProperties = {
  name: { type: 'string', description: 'Form name' },
  description: { type: 'string', description: 'Form description' },
  postActionProperty: {
    type: 'string',
    description: 'Redirect URL or success message, depending on postAction',
  },
  fields: {
    type: 'array',
    description: 'Form fields. Each field must include a label.',
    items: {
      type: 'object',
      properties: {
        id: { type: 'number', description: 'Existing field ID, when updating' },
        label: { type: 'string', description: 'Field label' },
        type: { type: 'string', description: 'Field type, such as text, email, or button' },
        alias: { type: 'string', description: 'Field alias' },
        defaultValue: { type: 'string', description: 'Initial field value' },
        showLabel: { type: 'boolean', description: 'Whether to display the label' },
        isRequired: { type: 'boolean', description: 'Whether the field is required' },
        helpMessage: { type: 'string', description: 'Help text shown with the field' },
        mappedObject: {
          type: 'string',
          enum: ['contact', 'company'],
          description: 'Mautic object mapped to this field',
        },
        mappedField: { type: 'string', description: 'Mapped contact or company field' },
        order: { type: 'number', description: 'Field order in the form' },
        properties: { type: 'object', description: 'Field-type-specific settings' },
        validation: { type: 'object', description: 'Field validation rules' },
      },
      required: ['label'],
    },
  },
  actions: {
    type: 'array',
    description: 'Actions to perform after form submission',
    items: {
      type: 'object',
      properties: {
        id: { type: 'number', description: 'Existing action ID, when updating' },
        name: { type: 'string', description: 'Action name' },
        description: { type: 'string', description: 'Action description' },
        type: { type: 'string', description: 'Action type, such as email.send.lead' },
        order: { type: 'number', description: 'Action order' },
        properties: { type: 'object', description: 'Settings for this action type' },
      },
      required: ['properties'],
    },
  },
  postAction: {
    type: 'string',
    enum: ['return', 'redirect', 'message'],
    description: 'Behavior after successful submission',
  },
  isPublished: { type: 'boolean', description: 'Whether to publish the form' },
  publishUp: { type: 'string', description: 'Publication start date and time' },
  publishDown: { type: 'string', description: 'Publication end date and time' },
  submissionLimit: { type: 'number', description: 'Maximum number of submissions' },
  submissionLimitMessage: { type: 'string', description: 'Message shown after reaching the limit' },
  template: { type: 'string', description: 'Form theme template' },
  inKioskMode: { type: 'boolean', description: 'Disable cookie tracking and IP association' },
  renderStyle: { type: 'boolean', description: 'Whether to render the form styles' },
  noIndex: { type: 'boolean', description: 'Whether to prevent search indexing' },
  formAttributes: { type: 'string', description: 'HTML attributes for the form element' },
  language: { type: 'string', description: 'Form language code, such as en_US' },
  formType: {
    type: 'string',
    enum: ['standalone', 'campaign'],
    description: 'Deprecated by Mautic 7.1 and removed in Mautic 8',
  },
};

export const toolDefinitions: ToolDefinition[] = [
  {
    name: 'list_forms',
    description: 'Get all forms with submission counts',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Search term' },
        limit: { type: 'number', description: 'Number of results', maximum: 200 },
        start: { type: 'number', description: 'Starting offset' },
        publishedOnly: { type: 'boolean', description: 'Only published forms' },
      },
    },
  },
  {
    name: 'get_form',
    description: 'Get form details and fields',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number', description: 'Form ID' },
      },
      required: ['id'],
    },
  },
  {
    name: 'get_form_submissions',
    description: 'Get form submission data',
    inputSchema: {
      type: 'object',
      properties: {
        formId: { type: 'number', description: 'Form ID' },
        limit: { type: 'number', description: 'Number of results', maximum: 200 },
        start: { type: 'number', description: 'Starting offset' },
        dateFrom: { type: 'string', description: 'Start date (YYYY-MM-DD)' },
        dateTo: { type: 'string', description: 'End date (YYYY-MM-DD)' },
      },
      required: ['formId'],
    },
  },
  {
    name: 'create_form',
    description: 'Create a form with fields and submission actions',
    inputSchema: {
      type: 'object',
      properties: formPayloadProperties,
      required: ['name', 'postActionProperty', 'fields', 'actions'],
    },
  },
  {
    name: 'update_form',
    description: 'Partially update an existing form',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number', description: 'Form ID' },
        ...formPayloadProperties,
      },
      required: ['id'],
    },
  },
  {
    name: 'delete_form',
    description: 'Permanently delete a form',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number', description: 'Form ID to delete' },
      },
      required: ['id'],
    },
  },
];

export const toolHandlers: Record<string, ToolHandler> = {
  async list_forms(client: MauticApiClient, args: any) {
    const params: any = {};
    if (args?.search) params.search = args.search;
    if (args?.limit) params.limit = Math.min(args.limit, 200);
    if (args?.start) params.start = args.start;
    if (args?.publishedOnly) params.publishedOnly = args.publishedOnly;

    const response = await client.v1.get('/forms', { params });
    return {
      content: [{ type: 'text', text: `Found ${response.data.total} forms:\n${JSON.stringify(response.data.forms, null, 2)}` }],
    };
  },

  async get_form(client: MauticApiClient, args: any) {
    const { id } = args;
    const response = await client.v1.get(`/forms/${id}`);
    return {
      content: [{ type: 'text', text: `Form details:\n${JSON.stringify(response.data.form, null, 2)}` }],
    };
  },

  async get_form_submissions(client: MauticApiClient, args: any) {
    const { formId, limit, start, dateFrom, dateTo } = args;
    const params: any = {};
    if (limit) params.limit = Math.min(limit, 200);
    if (start) params.start = start;
    if (dateFrom) params.dateFrom = dateFrom;
    if (dateTo) params.dateTo = dateTo;

    const response = await client.v1.get(`/forms/${formId}/submissions`, { params });
    return {
      content: [{ type: 'text', text: `Found ${response.data.total} form submissions:\n${JSON.stringify(response.data.submissions, null, 2)}` }],
    };
  },

  async create_form(client: MauticApiClient, args: any) {
    const response = await client.v1.post('/forms/new', args);
    return {
      content: [{ type: 'text', text: `Form created successfully:\n${JSON.stringify(response.data.form, null, 2)}` }],
    };
  },

  async update_form(client: MauticApiClient, args: any) {
    const { id, ...formData } = args;
    const response = await client.v1.patch(`/forms/${id}/edit`, formData);
    return {
      content: [{ type: 'text', text: `Form ${id} updated successfully:\n${JSON.stringify(response.data.form, null, 2)}` }],
    };
  },

  async delete_form(client: MauticApiClient, args: any) {
    const { id } = args;
    await client.v1.delete(`/forms/${id}/delete`);
    return {
      content: [{ type: 'text', text: `Form ${id} deleted successfully` }],
    };
  },
};
