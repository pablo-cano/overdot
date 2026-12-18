import { canonicalResearchUrl, researchSourceSchema, type ResearchSource } from '@overdot/core';

const citations = ['S1', 'S2', 'S3'] as const;

export function researchSnapshots(urls: string[], ledger: ResearchSource[]): ResearchSource[] {
  return urls.flatMap((url, index) => {
    const citation = citations[index];
    if (!citation || canonicalResearchUrl(url) !== url) return [];
    const recorded = researchSourceSchema.safeParse(ledger.find((entry) => entry.citation === citation && entry.url === url));
    if (recorded.success && (recorded.data.state === 'retrieved') === !!recorded.data.content) return [recorded.data];
    return [{ citation, url, state: 'pending', content: null }];
  });
}
