import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { OpenAPIObject, ParameterObject, SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';

import { errorSchema, routes, type Route } from './contract.js';

export const apiPrefix = '/api/v1';

function schema(definition: z.ZodType, io: 'input' | 'output' = 'output') {
  const json = z.toJSONSchema(definition, { io });
  delete json.$schema;
  // OpenAPI 3.1 accepts the JSON Schema vocabulary that Zod emits.
  return json as SchemaObject;
}

function params(location: ParameterObject['in'], definitions: z.ZodObject | undefined): ParameterObject[] {
  return Object.entries(definitions?.shape ?? {}).map(([name, definition]) => ({
    name,
    in: location,
    required: location === 'path' || !definition.safeParse(undefined).success,
    schema: schema(definition),
  }));
}

export function openapi(): OpenAPIObject {
  const paths: OpenAPIObject['paths'] = {};
  for (const [operationId, route] of Object.entries<Route>(routes)) {
    paths[route.path] ??= {};
    paths[route.path][route.method] = {
      operationId,
      summary: route.title,
      ...(route.access && { security: [{ bearerAuth: [] }], 'x-moradk-role': route.access }),
      parameters: [
        ...params('path', route.params),
        ...params('query', route.query),
        ...params('header', route.headers),
      ],
      ...(route.body && {
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: schema(route.body, 'input'),
              ...(route.example && { example: route.example }),
            },
          },
        },
      }),
      ...(route.audioBody && {
        requestBody: {
          required: true,
          content: { [route.audioBody]: { schema: { type: 'string', format: 'binary' } } },
        },
      }),
      ...(route.binaryBody && {
        requestBody: {
          required: true,
          content: Object.fromEntries(
            route.binaryBody.map((mime) => [mime, { schema: { type: 'string', format: 'binary' } }]),
          ),
        },
      }),
      responses: {
        [route.status ?? 200]: {
          description: 'Success',
          content: { 'application/json': { schema: schema(route.response) } },
        },
        default: {
          description: 'Stable machine-readable error',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/Error' } },
          },
        },
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'MORADK Marketplace API', version: '1.0.0' },
    servers: [{ url: apiPrefix }],
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
      schemas: { Error: schema(errorSchema) },
    },
  };
}

if (require.main === module) {
  writeFileSync(
    join(__dirname, '../../../../packages/contracts/openapi.json'),
    JSON.stringify(openapi(), null, 2) + '\n',
  );
}
