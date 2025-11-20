import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { createGqlResponseSchema, gqlResponseSchema } from './schemas.js';
import { parse, validate, execute, GraphQLError } from 'graphql';
import depthLimit from 'graphql-depth-limit';
import { schema } from './schema-builder.js';
import { createLoaders } from './loaders.js';

const plugin: FastifyPluginAsyncTypebox = async (fastify) => {
  const { prisma } = fastify;

  fastify.route({
    url: '/',
    method: 'POST',
    schema: {
      ...createGqlResponseSchema,
      response: {
        200: gqlResponseSchema,
      },
    },
    async handler(req) {
      const { query, variables } = req.body;

      try {
        // Парсим GraphQL запрос
        const documentAST = parse(query);

        // Валидируем с depth limit
        const validationErrors = validate(schema, documentAST, [depthLimit(5)]);

        if (validationErrors.length > 0) {
          return {
            errors: validationErrors,
          };
        }

        // Создаем новые loaders для каждого запроса
        const loaders = createLoaders(prisma);

        // Создаем контекст для resolvers
        const contextValue = {
          prisma,
          loaders,
        };

        // Выполняем GraphQL запрос
        const result = await execute({
          schema,
          document: documentAST,
          contextValue,
          variableValues: variables,
        });

        return result;
      } catch (error) {
        if (error instanceof GraphQLError) {
          return {
            errors: [error],
          };
        }
        throw error;
      }
    },
  });
};

export default plugin;
