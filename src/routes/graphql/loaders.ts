import DataLoader from 'dataloader';
import { PrismaClient } from '@prisma/client';
import { parseResolveInfo, ResolveTree } from 'graphql-parse-resolve-info';
import { GraphQLResolveInfo } from 'graphql';

export function createLoaders(prisma: PrismaClient, info?: GraphQLResolveInfo) {
  // Определяем, нужны ли нам включения для подписок
  let includeSubscriptions = { userSubscribedTo: false, subscribedToUser: false };
  
  if (info) {
    const parsedInfo = parseResolveInfo(info) as ResolveTree;
    if (parsedInfo && parsedInfo.fieldsByTypeName) {
      const userFields = parsedInfo.fieldsByTypeName.User;
      if (userFields) {
        includeSubscriptions = {
          userSubscribedTo: 'userSubscribedTo' in userFields,
          subscribedToUser: 'subscribedToUser' in userFields,
        };
      }
    }
  }

  const userLoader = new DataLoader(async (ids: readonly string[]) => {
    const include: any = {};
    
    if (includeSubscriptions.userSubscribedTo) {
      include.userSubscribedTo = {
        include: {
          author: true,
        },
      };
    }
    
    if (includeSubscriptions.subscribedToUser) {
      include.subscribedToUser = {
        include: {
          subscriber: true,
        },
      };
    }

    const users = await prisma.user.findMany({
      where: { id: { in: [...ids] } },
      include: Object.keys(include).length > 0 ? include : undefined,
    });

    const userMap = new Map(users.map((user) => [user.id, user]));
    return ids.map((id) => userMap.get(id) || null);
  });

  const postLoader = new DataLoader(async (ids: readonly string[]) => {
    const posts = await prisma.post.findMany({
      where: { id: { in: [...ids] } },
    });
    const postMap = new Map(posts.map((post) => [post.id, post]));
    return ids.map((id) => postMap.get(id) || null);
  });

  const profileLoader = new DataLoader(async (ids: readonly string[]) => {
    const profiles = await prisma.profile.findMany({
      where: { id: { in: [...ids] } },
    });
    const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));
    return ids.map((id) => profileMap.get(id) || null);
  });

  const memberTypeLoader = new DataLoader(async (ids: readonly string[]) => {
    const memberTypes = await prisma.memberType.findMany({
      where: { id: { in: [...ids] } },
    });
    const memberTypeMap = new Map(memberTypes.map((mt) => [mt.id, mt]));
    return ids.map((id) => memberTypeMap.get(id) || null);
  });

  const postsByAuthorLoader = new DataLoader(async (authorIds: readonly string[]) => {
    const posts = await prisma.post.findMany({
      where: { authorId: { in: [...authorIds] } },
    });

    const postsByAuthor = new Map<string, any[]>();
    authorIds.forEach((id) => postsByAuthor.set(id, []));
    
    posts.forEach((post) => {
      const authorPosts = postsByAuthor.get(post.authorId) || [];
      authorPosts.push(post);
      postsByAuthor.set(post.authorId, authorPosts);
    });

    return authorIds.map((id) => postsByAuthor.get(id) || []);
  });

  const profileByUserIdLoader = new DataLoader(async (userIds: readonly string[]) => {
    const profiles = await prisma.profile.findMany({
      where: { userId: { in: [...userIds] } },
    });
    const profileMap = new Map(profiles.map((profile) => [profile.userId, profile]));
    return userIds.map((id) => profileMap.get(id) || null);
  });

  const userSubscribedToLoader = new DataLoader(async (userIds: readonly string[]) => {
    const subscriptions = await prisma.subscribersOnAuthors.findMany({
      where: { subscriberId: { in: [...userIds] } },
      include: { author: true },
    });

    const subsByUser = new Map<string, any[]>();
    userIds.forEach((id) => subsByUser.set(id, []));

    subscriptions.forEach((sub) => {
      const userSubs = subsByUser.get(sub.subscriberId) || [];
      userSubs.push(sub.author);
      subsByUser.set(sub.subscriberId, userSubs);
    });

    return userIds.map((id) => subsByUser.get(id) || []);
  });

  const subscribedToUserLoader = new DataLoader(async (authorIds: readonly string[]) => {
    const subscriptions = await prisma.subscribersOnAuthors.findMany({
      where: { authorId: { in: [...authorIds] } },
      include: { subscriber: true },
    });

    const subsByAuthor = new Map<string, any[]>();
    authorIds.forEach((id) => subsByAuthor.set(id, []));

    subscriptions.forEach((sub) => {
      const authorSubs = subsByAuthor.get(sub.authorId) || [];
      authorSubs.push(sub.subscriber);
      subsByAuthor.set(sub.authorId, authorSubs);
    });

    return authorIds.map((id) => subsByAuthor.get(id) || []);
  });

  return {
    userLoader,
    postLoader,
    profileLoader,
    memberTypeLoader,
    postsByAuthorLoader,
    profileByUserIdLoader,
    userSubscribedToLoader,
    subscribedToUserLoader,
  };
}

// Функция для предзагрузки пользователей в кеш
export function primeUsersInLoader(users: any[], loaders: ReturnType<typeof createLoaders>) {
  users.forEach((user) => {
    loaders.userLoader.prime(user.id, user);
    
    // Предзагрузка связанных данных
    // Когда include: { userSubscribedTo: true }, Prisma возвращает массив SubscribersOnAuthors
    // с полями author (User) и subscriber (User)
    if (user.userSubscribedTo && Array.isArray(user.userSubscribedTo)) {
      user.userSubscribedTo.forEach((sub: any) => {
        // sub может быть SubscribersOnAuthors объектом с author полем
        // или просто User объектом, проверяем оба случая
        const authorUser = sub.author || sub;
        if (authorUser && authorUser.id) {
          loaders.userLoader.prime(authorUser.id, authorUser);
        }
      });
    }
    
    if (user.subscribedToUser && Array.isArray(user.subscribedToUser)) {
      user.subscribedToUser.forEach((sub: any) => {
        // sub может быть SubscribersOnAuthors объектом с subscriber полем
        // или просто User объектом, проверяем оба случая
        const subscriberUser = sub.subscriber || sub;
        if (subscriberUser && subscriberUser.id) {
          loaders.userLoader.prime(subscriberUser.id, subscriberUser);
        }
      });
    }
  });
}
