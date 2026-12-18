'use client';

import type { ContextGraph, ContextNode, MapFocus } from '@overdot/core';
import {
  ArrowLeft, ArrowUpRight, Bot, Brain, ListTodo, ChevronRight, Download, FileText,
  Focus, Folder, Globe, ListFilter, MessageCircle, Network, RotateCcw, Search, Sparkles, X,
} from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import { AgentAvatar } from '../agent-avatar';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { indexGraph, neighborhood } from './layout';
import './map.css';

const icons = {
  project: Folder, agent: Bot, chat: MessageCircle, task: ListTodo,
  memory: Brain, skill: Sparkles, file: FileText, source: Globe,
};
const kinds = Object.keys(icons) as ContextNode['kind'][];
const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

function destination({ kind, ref, projectId }: ContextNode) {
  switch (kind) {
    case 'agent': return '/workspace/agents/' + ref;
    case 'project': return '/workspace/projects/' + ref;
    case 'chat': return '/workspace/conversations/' + ref;
    case 'task': return '/workspace/tasks/' + ref;
    case 'memory': return projectId ? `/workspace/projects/${projectId}/knowledge/${ref}` : '/workspace/practice';
    case 'source': return ref;
    case 'file': return '/api/files/' + ref;
  }
}

function Glyph({ node }: { node: ContextNode }) {
  const Icon = icons[node.kind];
  return <span className="map-glyph" data-kind={node.kind} data-custom-avatar={!!node.appearance} aria-hidden="true">
    {node.kind === 'agent'
      ? <AgentAvatar agentId={node.ref ?? node.key} appearance={node.appearance} className="size-full" />
      : <Icon />}
  </span>;
}

export function ContextExplorer({ data, demo, focus }: {
  data: ContextGraph; demo?: Record<string, string>; focus?: MapFocus;
}) {
  const t = useTranslations('ContextMap');
  const label = useTranslations('Workspace');
  const fallback = useTranslations('Agents')('defaultName');
  const [trail, move] = useState([data.initial]);
  const [extended, extend] = useState(true);
  const [query, search] = useState('');
  const [filter, restrict] = useState<ContextNode['kind'] | 'all'>('all');
  const [hover, highlight] = useState<string>();
  const current = useRef<HTMLDivElement>(null);
  const selected = data.nodes.some((node) => node.key === trail.at(-1)) ? trail.at(-1)! : data.initial;
  const graph = useMemo(() => indexGraph(data), [data]);
  const { center, nodes, direct, edges, points, neighbors } = useMemo(
    () => neighborhood(data, graph, selected, extended), [data, graph, selected, extended],
  );
  const title = (node: ContextNode) => node.title ?? fallback;
  const name = (node: ContextNode) => title(node) + (node.version ? ' · ' + t('version', { version: node.version }) : '');
  const href = demo ? undefined : destination(center);
  const term = normalize(query.trim());
  const browsing = !!term || filter !== 'all';
  const matches = browsing ? data.nodes.filter((node) =>
    (filter === 'all' || node.kind === filter) && normalize(name(node) + ' ' + (node.kind === 'source' ? node.ref : '')).includes(term)) : [];
  const matchKeys = browsing ? new Set(matches.map((node) => node.key)) : undefined;
  const spotlight = hover && points.has(hover) ? hover : selected;
  function clearSearch() {
    restrict('all');
    search('');
  }
  function visit(key: string) {
    if (key !== selected) move([...trail.slice(-49), key]);
    clearSearch();
    highlight(undefined);
    requestAnimationFrame(() => {
      current.current?.focus({ preventScroll: true });
      current.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  const rows = browsing ? matches.map((node) => ({ node, relation: undefined })) : neighbors;
  return (
    <section className="context-map" aria-label={label('map')}>
      {!demo && <div className="map-tools">
        <label className="relative min-w-0 grow">
          <Search className="absolute top-3 left-3 size-4 text-muted-foreground" aria-hidden="true" />
          <Input type="search" className="h-10 pl-9" value={query} onChange={(e) => search(e.target.value)}
            aria-label={t('search')} placeholder={t('search')} />
        </label>
        <div className="flex min-w-0 flex-wrap gap-1" role="group" aria-label={t('filter')}>
          {kinds.map((kind) => {
            const count = data.nodes.filter((n) => n.kind === kind).length;
            const Icon = icons[kind];
            return count > 0 && <button type="button" className="map-filter" key={kind} aria-pressed={kind === filter}
              onClick={() => restrict(kind === filter ? 'all' : kind)}>
              <Icon className="size-3.5" aria-hidden="true" />{t(`kind.${kind}`)} <span>{count}</span>
            </button>;
          })}
        </div>
      </div>}
      <div className="map-body" data-browsing={browsing}>
        <div className="map-stage">
          <div className="map-bar">
            <span className="inline-flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
              <Network className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{demo ? t('sample') : t('visible', { count: nodes.length, total: data.nodes.length })}</span>
            </span>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" aria-label={t('back')} title={t('back')} disabled={trail.length === 1}
                onClick={() => { move(trail.slice(0, -1)); clearSearch(); }}><ArrowLeft aria-hidden="true" /></Button>
              <Button variant="ghost" size="icon" aria-pressed={!extended} aria-label={t('direct')} title={t('direct')}
                onClick={() => extend(!extended)}><Focus aria-hidden="true" /></Button>
              <Button variant="ghost" size="icon" aria-label={t('reset')} title={t('reset')}
                onClick={() => { move([data.initial]); extend(true); clearSearch(); }}><RotateCcw aria-hidden="true" /></Button>
            </div>
          </div>
          <div className="map-plot">
            <svg viewBox="0 0 800 480" preserveAspectRatio="none" aria-hidden="true">
              {edges.map(({ from, to }) => {
                const a = points.get(from)!, b = points.get(to)!;
                const lit = from === spotlight || to === spotlight;
                const cross = (a.x - 400) * (b.y - 232) - (a.y - 232) * (b.x - 400);
                const bend = from === selected || to === selected ? 0.1 : (cross >= 0 ? -1 : 1) * 0.32;
                const cx = (a.x + b.x) / 2 + bend * (a.y - b.y);
                const cy = (a.y + b.y) / 2 + bend * (b.x - a.x);
                const path = `M${a.x} ${a.y} Q${cx} ${cy} ${b.x} ${b.y}`;
                return <g key={from + '|' + to} data-lit={lit}>
                  <path d={path} vectorEffect="non-scaling-stroke" />
                  {lit && <path d={path} pathLength={100} className="map-signal" vectorEffect="non-scaling-stroke" />}
                </g>;
              })}
            </svg>
            {nodes.map((node) => {
              const point = points.get(node.key)!;
              const style = { left: point.x / 8 + '%', top: point.y / 4.8 + '%' };
              const caption = <><Glyph node={node} /><span dir="auto" className="map-caption">{title(node)}</span></>;
              const description = t(`kind.${node.kind}`) + ' · ' + name(node);
              return node.key === selected
                ? <div key={node.key} ref={current} className="map-node map-center" style={style} tabIndex={-1}
                    role="group" aria-label={description}>{caption}</div>
                : <button type="button" key={node.key} className="map-node" style={style} title={description}
                    aria-label={description} data-near={direct.has(node.key)} data-match={matchKeys?.has(node.key)} data-active={node.key === spotlight}
                    onMouseEnter={() => highlight(node.key)} onMouseLeave={() => highlight(undefined)}
                    onFocus={() => highlight(node.key)} onBlur={() => highlight(undefined)}
                    onClick={() => visit(node.key)}>{caption}</button>;
            })}
          </div>
        </div>
        <aside className="map-details" aria-label={t('details')}>
          {browsing ? (
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex min-w-0 items-center gap-2 font-semibold" aria-live="polite">
                <ListFilter aria-hidden="true" className="size-4 shrink-0" />{t('results', { count: matches.length })}
              </h2>
              <Button variant="ghost" size="icon" aria-label={t('clear')} onClick={clearSearch}><X aria-hidden="true" /></Button>
            </div>
          ) : (
            <>
              <div aria-live="polite" aria-atomic="true">
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Glyph node={center} />{t(`kind.${center.kind}`)}{center.version ? ' · ' + t('version', { version: center.version }) : ''}
                </div>
                <h3 dir="auto" className="mt-2 text-xl leading-tight font-semibold tracking-tight">{title(center)}</h3>
                {demo && <p className="mt-2 text-sm leading-5 text-muted-foreground">{demo[center.key]}</p>}
                {!demo && center.kind === 'source' && <p className="mt-1 text-xs text-muted-foreground">{center.ref}</p>}
              </div>
              {!demo && <div className="mt-3 flex flex-wrap gap-2">
                {href && <Button asChild size="sm">
                  {center.kind === 'source' || center.kind === 'file'
                    ? <a href={href} target={center.kind === 'source' ? '_blank' : undefined} rel="noreferrer noopener">
                        {center.kind === 'file' ? <><Download aria-hidden="true" />{t('download')}</> : <>{t('external')}<ArrowUpRight aria-hidden="true" /></>}
                      </a>
                    : <Link prefetch={false} href={href}>{t('open')} <ArrowUpRight aria-hidden="true" /></Link>}
                </Button>}
                {(center.kind === 'agent' || center.kind === 'project') && center.ref !== focus?.id &&
                  <Button asChild size="sm" variant="outline"><Link prefetch={false} href={`/workspace/map?${center.kind}=${center.ref}`}>
                    <Focus aria-hidden="true" />{t('isolate')}
                  </Link></Button>}
              </div>}
              <p className="mt-5 text-xs font-medium text-muted-foreground">{t('connections', { count: neighbors.length })}</p>
            </>
          )}
          {rows.length ? (
            <ul key={browsing ? 'results' : selected} className="map-list">
              {rows.map(({ node, relation }) => (
                <li key={node.key + ':' + relation}>
                  <button type="button" onClick={() => visit(node.key)} onMouseEnter={() => highlight(node.key)}
                    onMouseLeave={() => highlight(undefined)} onFocus={() => highlight(node.key)} onBlur={() => highlight(undefined)}>
                    <Glyph node={node} />
                    <span className="min-w-0 grow">
                      <span className="block text-xs text-muted-foreground">{relation ? t(`relation.${relation}`) : t(`kind.${node.kind}`)}</span>
                      <span dir="auto" className="block text-sm font-medium">{name(node)}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-4 text-sm leading-6 text-muted-foreground">{t(browsing ? 'empty' : 'alone')}</p>}
        </aside>
      </div>
    </section>
  );
}
