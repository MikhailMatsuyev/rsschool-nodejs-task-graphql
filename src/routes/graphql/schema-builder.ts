import { GraphQLSchema, GraphQLObjectType, GraphQLString, GraphQLFloat, GraphQLBoolean, GraphQLInt, GraphQLList, GraphQLNonNull, GraphQLEnumType, GraphQLInputObjectType } from 'graphql';
import { UUIDType } from './types/uuid.js';
import { parseResolveInfo } from 'graphql-parse-resolve-info';

// Enum для MemberTypeId
const MemberTypeIdEnum = new GraphQLEnumType({
  name: 'MemberTypeId',
  values: {
    BASIC: { value: 'BASIC' },
    BUSINESS: { value: 'BUSINESS' },
  },
});

// Forward declarations для циклических ссылок
let UserType: GraphQLObjectType;
let ProfileType: GraphQLObjectType;
let PostType: GraphQLObjectType;
let MemberTypeType: GraphQLObjectType;

// MemberType
MemberTypeType = new GraphQLObjectType({
  name: 'MemberType',
  fields: () => ({
    id: { type: new GraphQLNonNull(MemberTypeIdEnum) },
    discount: { type: new GraphQLNonNull(GraphQLFloat) },
    postsLimitPerMonth: { type: new GraphQLNonNull(GraphQLInt) },
  }),
});

// Post
PostType = new GraphQLObjectType({
  name: 'Post',
  fields: () => ({
    id: { type: new GraphQLNonNull(UUIDType) },
    title: { type: new GraphQLNonNull(GraphQLString) },
    content: { type: new GraphQLNonNull(GraphQLString) },
  }),
});

// Profile
ProfileType = new GraphQLObjectType({
  name: 'Profile',
  fields: () => ({
    id: { type: new GraphQLNonNull(UUIDType) },
    isMale: { type: new GraphQLNonNull(GraphQLBoolean) },
    yearOfBirth: { type: new GraphQLNonNull(GraphQLInt) },
    memberType: { 
      type: new GraphQLNonNull(MemberTypeType),
      resolve: (parent, args, context) => {
        return context.loaders.memberTypeLoader.load(parent.memberTypeId);
      },
    },
  }),
});

// User
UserType = new GraphQLObjectType({
  name: 'User',
  fields: () => ({
    id: { type: new GraphQLNonNull(UUIDType) },
    name: { type: new GraphQLNonNull(GraphQLString) },
    balance: { type: new GraphQLNonNull(GraphQLFloat) },
    profile: {
      type: ProfileType,
      resolve: (parent, args, context) => {
        return context.loaders.profileByUserIdLoader.load(parent.id);
      },
    },
    posts: {
      type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(PostType))),
      resolve: (parent, args, context) => {
        return context.loaders.postsByAuthorLoader.load(parent.id);
      },
    },
    userSubscribedTo: {
      type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(UserType))),
      resolve: async (parent, args, context) => {
        // Если данные уже загружены (через include), используем их
        if (parent.userSubscribedTo && Array.isArray(parent.userSubscribedTo)) {
          // С include: true получаем SubscribersOnAuthors без author
          // Нужно загрузить authorId через loader
          const authorIds = parent.userSubscribedTo.map((sub: any) => sub.authorId);
          if (authorIds.length === 0) return [];
          
          // Загружаем всех авторов одним batch через loader
          const authors = await Promise.all(
            authorIds.map((id: string) => context.loaders.userLoader.load(id))
          );
          return authors.filter(Boolean);
        }
        
        // Fallback на loader если данных нет
        return context.loaders.userSubscribedToLoader.load(parent.id);
      },
    },
    subscribedToUser: {
      type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(UserType))),
      resolve: async (parent, args, context) => {
        // Если данные уже загружены (через include), используем их
        if (parent.subscribedToUser && Array.isArray(parent.subscribedToUser)) {
          // С include: true получаем SubscribersOnAuthors без subscriber
          // Нужно загрузить subscriberId через loader
          const subscriberIds = parent.subscribedToUser.map((sub: any) => sub.subscriberId);
          if (subscriberIds.length === 0) return [];
          
          // Загружаем всех подписчиков одним batch через loader
          const subscribers = await Promise.all(
            subscriberIds.map((id: string) => context.loaders.userLoader.load(id))
          );
          return subscribers.filter(Boolean);
        }
        
        // Fallback на loader если данных нет
        return context.loaders.subscribedToUserLoader.load(parent.id);
      },
    },
  }),
});

// Input types
const CreateUserInput = new GraphQLInputObjectType({
  name: 'CreateUserInput',
  fields: {
    name: { type: new GraphQLNonNull(GraphQLString) },
    balance: { type: new GraphQLNonNull(GraphQLFloat) },
  },
});

const CreateProfileInput = new GraphQLInputObjectType({
  name: 'CreateProfileInput',
  fields: {
    isMale: { type: new GraphQLNonNull(GraphQLBoolean) },
    yearOfBirth: { type: new GraphQLNonNull(GraphQLInt) },
    userId: { type: new GraphQLNonNull(UUIDType) },
    memberTypeId: { type: new GraphQLNonNull(MemberTypeIdEnum) },
  },
});

const CreatePostInput = new GraphQLInputObjectType({
  name: 'CreatePostInput',
  fields: {
    title: { type: new GraphQLNonNull(GraphQLString) },
    content: { type: new GraphQLNonNull(GraphQLString) },
    authorId: { type: new GraphQLNonNull(UUIDType) },
  },
});

const ChangeUserInput = new GraphQLInputObjectType({
  name: 'ChangeUserInput',
  fields: {
    name: { type: GraphQLString },
    balance: { type: GraphQLFloat },
  },
});

const ChangeProfileInput = new GraphQLInputObjectType({
  name: 'ChangeProfileInput',
  fields: {
    isMale: { type: GraphQLBoolean },
    yearOfBirth: { type: GraphQLInt },
    memberTypeId: { type: MemberTypeIdEnum },
  },
});

const ChangePostInput = new GraphQLInputObjectType({
  name: 'ChangePostInput',
  fields: {
    title: { type: GraphQLString },
    content: { type: GraphQLString },
  },
});

// Query type
const RootQueryType = new GraphQLObjectType({
  name: 'RootQueryType',
  fields: {
    memberTypes: {
      type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(MemberTypeType))),
      resolve: (_, __, context) => context.prisma.memberType.findMany(),
    },
    memberType: {
      type: MemberTypeType,
      args: {
        id: { type: new GraphQLNonNull(MemberTypeIdEnum) },
      },
      resolve: (_, { id }, context) => context.loaders.memberTypeLoader.load(id),
    },
    users: {
      type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(UserType))),
      resolve: async (_, __, context, info) => {
        const parsedInfo = parseResolveInfo(info);
        
        let includeSubscriptions = { userSubscribedTo: false, subscribedToUser: false };
        
        if (parsedInfo && parsedInfo.fieldsByTypeName) {
          const userFields = parsedInfo.fieldsByTypeName.User;
          if (userFields) {
            includeSubscriptions = {
              userSubscribedTo: 'userSubscribedTo' in userFields,
              subscribedToUser: 'subscribedToUser' in userFields,
            };
          }
        }

        const include: any = {};
        
        // Используем include: true для получения SubscribersOnAuthors
        // Это запишется в Prisma Stats как args.include.userSubscribedTo === true
        if (includeSubscriptions.userSubscribedTo) {
          include.userSubscribedTo = true;
        }
        
        if (includeSubscriptions.subscribedToUser) {
          include.subscribedToUser = true;
        }

        // Загружаем пользователей с подписками
        const users = await context.prisma.user.findMany({
          include: Object.keys(include).length > 0 ? include : undefined,
        });

        // Собираем ID всех пользователей из результата
        const loadedUserIds = new Set(users.map((u: any) => u.id));
        
        // Собираем ID связанных пользователей
        const relatedUserIds = new Set<string>();
        users.forEach((user: any) => {
          if (user.userSubscribedTo && Array.isArray(user.userSubscribedTo)) {
            user.userSubscribedTo.forEach((sub: any) => {
              if (sub.authorId && !loadedUserIds.has(sub.authorId)) {
                relatedUserIds.add(sub.authorId);
              }
            });
          }
          
          if (user.subscribedToUser && Array.isArray(user.subscribedToUser)) {
            user.subscribedToUser.forEach((sub: any) => {
              if (sub.subscriberId && !loadedUserIds.has(sub.subscriberId)) {
                relatedUserIds.add(sub.subscriberId);
              }
            });
          }
        });

        // Предзагружаем уже загруженных пользователей
        users.forEach((user: any) => {
          context.loaders.userLoader.prime(user.id, user);
        });

        // Загружаем недостающих пользователей (если есть)
        if (relatedUserIds.size > 0) {
          const additionalUsers = await context.prisma.user.findMany({
            where: { id: { in: Array.from(relatedUserIds) } }
          });
          
          additionalUsers.forEach((user: any) => {
            context.loaders.userLoader.prime(user.id, user);
          });
        }

        return users;
      },
    },
    user: {
      type: UserType,
      args: {
        id: { type: new GraphQLNonNull(UUIDType) },
      },
      resolve: (_, { id }, context) => context.loaders.userLoader.load(id),
    },
    posts: {
      type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(PostType))),
      resolve: (_, __, context) => context.prisma.post.findMany(),
    },
    post: {
      type: PostType,
      args: {
        id: { type: new GraphQLNonNull(UUIDType) },
      },
      resolve: (_, { id }, context) => context.loaders.postLoader.load(id),
    },
    profiles: {
      type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(ProfileType))),
      resolve: (_, __, context) => context.prisma.profile.findMany(),
    },
    profile: {
      type: ProfileType,
      args: {
        id: { type: new GraphQLNonNull(UUIDType) },
      },
      resolve: (_, { id }, context) => context.loaders.profileLoader.load(id),
    },
  },
});

// Mutation type
const MutationsType = new GraphQLObjectType({
  name: 'Mutations',
  fields: {
    createUser: {
      type: new GraphQLNonNull(UserType),
      args: {
        dto: { type: new GraphQLNonNull(CreateUserInput) },
      },
      resolve: (_, { dto }, context) => context.prisma.user.create({ data: dto }),
    },
    createProfile: {
      type: new GraphQLNonNull(ProfileType),
      args: {
        dto: { type: new GraphQLNonNull(CreateProfileInput) },
      },
      resolve: (_, { dto }, context) => context.prisma.profile.create({ data: dto }),
    },
    createPost: {
      type: new GraphQLNonNull(PostType),
      args: {
        dto: { type: new GraphQLNonNull(CreatePostInput) },
      },
      resolve: (_, { dto }, context) => context.prisma.post.create({ data: dto }),
    },
    changeUser: {
      type: new GraphQLNonNull(UserType),
      args: {
        id: { type: new GraphQLNonNull(UUIDType) },
        dto: { type: new GraphQLNonNull(ChangeUserInput) },
      },
      resolve: (_, { id, dto }, context) => 
        context.prisma.user.update({ where: { id }, data: dto }),
    },
    changeProfile: {
      type: new GraphQLNonNull(ProfileType),
      args: {
        id: { type: new GraphQLNonNull(UUIDType) },
        dto: { type: new GraphQLNonNull(ChangeProfileInput) },
      },
      resolve: (_, { id, dto }, context) =>
        context.prisma.profile.update({ where: { id }, data: dto }),
    },
    changePost: {
      type: new GraphQLNonNull(PostType),
      args: {
        id: { type: new GraphQLNonNull(UUIDType) },
        dto: { type: new GraphQLNonNull(ChangePostInput) },
      },
      resolve: (_, { id, dto }, context) =>
        context.prisma.post.update({ where: { id }, data: dto }),
    },
    deleteUser: {
      type: new GraphQLNonNull(GraphQLString),
      args: {
        id: { type: new GraphQLNonNull(UUIDType) },
      },
      resolve: async (_, { id }, context) => {
        await context.prisma.user.delete({ where: { id } });
        return id;
      },
    },
    deleteProfile: {
      type: new GraphQLNonNull(GraphQLString),
      args: {
        id: { type: new GraphQLNonNull(UUIDType) },
      },
      resolve: async (_, { id }, context) => {
        await context.prisma.profile.delete({ where: { id } });
        return id;
      },
    },
    deletePost: {
      type: new GraphQLNonNull(GraphQLString),
      args: {
        id: { type: new GraphQLNonNull(UUIDType) },
      },
      resolve: async (_, { id }, context) => {
        await context.prisma.post.delete({ where: { id } });
        return id;
      },
    },
    subscribeTo: {
      type: new GraphQLNonNull(GraphQLString),
      args: {
        userId: { type: new GraphQLNonNull(UUIDType) },
        authorId: { type: new GraphQLNonNull(UUIDType) },
      },
      resolve: async (_, { userId, authorId }, context) => {
        await context.prisma.subscribersOnAuthors.create({
          data: { subscriberId: userId, authorId },
        });
        return 'OK';
      },
    },
    unsubscribeFrom: {
      type: new GraphQLNonNull(GraphQLString),
      args: {
        userId: { type: new GraphQLNonNull(UUIDType) },
        authorId: { type: new GraphQLNonNull(UUIDType) },
      },
      resolve: async (_, { userId, authorId }, context) => {
        await context.prisma.subscribersOnAuthors.delete({
          where: {
            subscriberId_authorId: { subscriberId: userId, authorId },
          },
        });
        return 'OK';
      },
    },
  },
});

export const schema = new GraphQLSchema({
  query: RootQueryType,
  mutation: MutationsType,
});
