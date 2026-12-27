import type { Resolvers } from '../generated/graphql.js';
import { Mutation } from './mutation-resolvers.js';
import { Query } from './query-resolvers.js';
import { Continent, Country, Language } from './type-resolvers.js';

export const resolvers: Resolvers = { Query, Mutation, Country, Continent, Language };
