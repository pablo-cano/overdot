import { marketplace } from '@overdot/db/workspace';
import { notFound } from 'next/navigation';
import { getDatabase, requireWorkspace } from '@/server/context';
import { ReviewQueue } from '@/components/store-review';

export default async function StoreReviewPage() {
  const { ownerId, scope } = await requireWorkspace();
  const store = marketplace(getDatabase(), ownerId, scope.actorId);
  const [items, reviewers] = await Promise.all([store.queue(), store.reviewers()]);
  if (!items) notFound();
  return <ReviewQueue reviewers={reviewers} items={items} />;
}
