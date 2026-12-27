import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: 'src/schema/schema.graphql',
  generates: {
    'src/generated/graphql.ts': {
      plugins: ['typescript', 'typescript-resolvers'],
      config: {
        useTypeImports: true,
        useIndexSignature: true,
        strictScalars: true,
        scalars: { ID: 'string' },
        contextType: '../context.js#GraphQLContext',
        mappers: {
          Country: '../db/records.js#CountryRecord',
          Continent: '../db/records.js#ContinentRecord',
          Language: '../db/records.js#LanguageRecord',
        },
      },
    },
  },
};

export default config;
