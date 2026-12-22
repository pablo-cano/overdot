const areas = {
  atlas: /\batlas\b|아틀라스/iu,
  about:
    /copias? de seguridad|restaurar|backup|restore|sauvegarde|restaurer|ripristin|sicherung|wiederherstell|백업|복원|actualiza(?:r|ci[oó]n|ciones)|updates?|mises? à jour|aggiorna|aktualisier|업데이트/iu,
  models:
    /claves? de (?:ia|api)|api[- ]?key|openrouter|openai|modelos?|proveedores?|models?|providers?|modèles?|fournisseurs?|modelli?|fornitore|modelle?|anbieter|모델|제공자/iu,
  access: /usuarios|users|utilisateurs|utenti|benutzer|사용자/iu,
  automations:
    /automat|programaci[oó]n|programaciones|programad[ao]s?|scheduled?|zeitplan|planung|pianific|planifi|예약|자동화/iu,
  approvals:
    /necesita mi atenci[oó]n|needs my attention|mon attention|mia attenzione|meine aufmerksamkeit|내 확인|aprobaci|aprueba|approve|approval|autoriza|approv|genehmig|승인/iu,
  tasks:
    /tareas?|tasks?|oficina|office|revisi[oó]n|review|travail|tâches?|attivit[aà]|compiti|aufgaben?|작업|검토/iu,
  notifications: /notifica|avisos?|alerts?|benachricht|알림/iu,
  activity: /activi|pending|pendiente|aktivit|내역/iu,
  map: /mapa|map\b|carte|mappa|karte|지도/iu,
  pages: /p[aá]gina|pages?|pagine?|seiten?|페이지/iu,
  projects: /pro[gjy]e[tkc]|projekt|projets?|progetti|프로젝트/iu,
  practice:
    /enseñame|enséñame|teach me|apprends-moi|insegnami|bring mir|가르쳐|pr[aá]cti|prati|practi|habilidad|skills?|[üu]bung|f[aä]higkeit|연습|기술/iu,
  store: /tienda|store|plantilla|boutique|negozio|vorlagen|매장|스토어/iu,
  integrations: /integra|connect|conecta|calendar|calendario|kalender|verbinde|연동|연결/iu,
  agents: /\bdots?\b|agent|asistente|assistent|도트|에이전트/iu,
  coding: /repositorio|dépôt|c[oó]digo|repo[s ]|repository|code\b|codice|github|코드|저장소/iu,
  organizations: /organiza|organisation|organizza|조직/iu,
  admin: /admin|administr|verwalten|관리자/iu,
  platform: /platform|plataforma|plateforme|piattaforma|플랫폼/iu,
  settings:
    /ajustes|configura|contrase|seguridad|backup|restore|recover|settings|password|param[eè]tr|r[eé]glage|sauvegarde|impostaz|einstellung|sicherung|모델|설정|백업/iu,
} as const;

export function suggestedArea(text: string) {
  if (areas.store.test(text)) return 'store';
  if (projectAccessRequest(text) && areas.projects.test(text)) return 'projects';
  if (areas.coding.test(text)) return 'coding';
  if (wantsCreation(text) && areas.agents.test(text)) return 'agents';
  if (
    /^(?:recupera|busca|encuentra|find|search|retrieve|retrouve|cherche|cerca|ritrova|suche|finde)\s|찾아/iu.test(
      text.trim(),
    ) &&
    !/proyecto|projet|project|projekt|progetto|프로젝트/iu.test(text)
  )
    return 'history';
  return (Object.keys(areas) as (keyof typeof areas)[]).find((key) => areas[key].test(text));
}

export function projectAccessRequest(text: string) {
  return /(?:qui[eé]n(?:es)? (?:tiene[n]? acceso|puede[n]? ver)|who (?:has access|can (?:view|see))|qui (?:a acc[eè]s|peut voir)|chi (?:ha accesso|pu[oò] vedere)|wer (?:hat zugriff|kann)|누가.*(?:접근|볼 수))/iu.test(
    text,
  );
}

export function dotPurpose(text: string) {
  const purpose = text
    .replace(
      /^.*?(?:\bdot\b|asistente|assistant|assistent[ei]?|agente?|도트)\s*(?:(?:para|for|pour|per|zum|für)\s+)?/iu,
      '',
    )
    .replace(/[«»"“”]/gu, '')
    .trim();
  return {
    name:
      purpose
        .split(/\s+(?:llamad[oa]|named|called|nommée?|chiamat[ao]|namens)\s+/iu)
        .at(-1)
        ?.replace(/^(?:llamad[oa]|named|called|nommée?|chiamat[ao]|namens)\s+/iu, '')
        .trim() ?? '',
    purpose,
  };
}

export function managementRequest(text: string) {
  if (projectAccessRequest(text) && areas.projects.test(text)) return true;
  return /^(?:(?:por favor|please|bitte|s'il te plaît|per favore)[, ]+)?(?:recupera|encuentra|compara|enséña|enseña|compare|search|retrieve|retrouve|cherche|cerca|ritrova|suche|finde|cre[aá]|haz|guarda|archiva|cancela|pausa|reanuda|muestra|ver|abre|abrir|configura|conecta|desconecta|cambia|edita|revisa|gestiona|programa|busca|dame|create|make|save|cancel|pause|resume|show|view|open|configure|connect|disconnect|change|edit|manage|review|schedule|find|crée|ouvre|affiche|montre|enregistre|annule|reprends|modifie|apri|mostra|salva|annulla|riprendi|modifica|erstelle|öffne|zeige|speichere|pausiere|ändere|starte|stoppe)(?:me)?(?:\s|$)|(?:열어|만들|보여|저장|변경|취소|설정|일시중지|재개|확인)/iu.test(
    text.trim(),
  );
}

export function wantsCreation(text: string) {
  return /(?:pide|solicita|request|ask for|demande|chiedi|bitte um).{0,30}(?:revisi[oó]n|review|révision|revisione|prüfung)|^(?:cre[aá]|haz|create|make|crée|erstelle)(?:me)?\s|만들/iu.test(
    text.trim(),
  );
}

export function projectName(text: string) {
  return text
    .replace(
      /^.*?(?:proyecto|project|projet|progetto|projekt)\s+(?:(?:llamado|named|called|nommé|chiamato|namens)\s+)?/iu,
      '',
    )
    .replace(/[«»"“”]/gu, '')
    .trim();
}

export function requestedFormat(text: string) {
  return (['pdf', 'docx', 'xlsx', 'pptx'] as const).find((format) =>
    new RegExp('\\b' + format + '\\b', 'i').test(text),
  );
}

export function weeklyRequest(text: string) {
  return /(?:cada|todos los|every|each|chaque|tous les|ogni|jeden|jeder|매주)\s*(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|[a-z]+days?|[a-z]+tag|mittwoch|[a-z]+di|[a-z]+d[iì]|dimanche|sabato|domenica|[월화수목금토일]요일)|semanal|weekly|hebdomadaire|settimanale|wöchentlich|매주/iu.test(
    text,
  );
}

export function searchTerms(text: string) {
  return text
    .replace(
      /^(?:recupera|busca|encuentra|find|search(?: for)?|retrieve|retrouve|cherche|cerca|ritrova|suche|finde)\s+(?:(?:la|el|las|los|mi|my|the|le|les|il|die|den|das)\s+)?/iu,
      '',
    )
    .replace(/(?: del | de la | from | about | du | sul | vom ).*|찾아.*$/iu, '')
    .trim()
    .slice(0, 160);
}
