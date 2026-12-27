import type { ApolloServerPlugin } from '@apollo/server';

import type { GraphQLContext } from '../context.js';

/**
 * Logs one line per operation with its name, duration and how many Cypher statements it sent.
 * Errors are logged with their original cause here, because clients only see the masked message.
 */
export function loggingPlugin(): ApolloServerPlugin<GraphQLContext> {
  return {
    async requestDidStart() {
      const started = performance.now();
      return {
        async didEncounterErrors({ contextValue, errors, operationName }) {
          for (const error of errors) {
            const code = error.extensions?.['code'];
            const isClientError = typeof code === 'string' && code !== 'INTERNAL_SERVER_ERROR';
            const entry = {
              operationName,
              code,
              path: error.path,
              err: error.originalError ?? error,
            };
            if (isClientError) {
              contextValue.log.info(entry, error.message);
            } else {
              contextValue.log.error(entry, 'GraphQL operation failed');
            }
          }
        },
        async willSendResponse({ contextValue, operationName, errors }) {
          contextValue.log.info(
            {
              operationName: operationName ?? 'anonymous',
              durationMs: Math.round(performance.now() - started),
              cypherQueries: contextValue.db.stats.count,
              errors: errors?.length ?? 0,
            },
            'graphql',
          );
        },
      };
    },
  };
}
