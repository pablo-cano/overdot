import { mentionedWeekdays, scheduleText } from '@overdot/core';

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
  activity: /\b(?:actividad|activity|activité|attività|pending|pendientes?|aktivität)\b|내역/iu,
  map: /\b(?:mapa|map|carte|mappa|karte)\b|지도/iu,
  pages: /p[aá]gina|pages?|pagine?|seiten?|페이지/iu,
  projects: /\b(?:proyectos?|projects?|projets?|progett[oi]|projekte?)\b|프로젝트/iu,
  practice:
    /enseñame|enséñame|teach me|apprends-moi|insegnami|bring mir|가르쳐|pr[aá]cti|prati|practi|habilidad|skills?|[üu]bung|f[aä]higkeit|연습|기술/iu,
  store: /tienda|store|plantilla|boutique|negozio|vorlagen|매장|스토어/iu,
  integrations: /integra|connect|conecta|calendar|calendario|kalender|verbinde|연동|연결/iu,
  agents: /\b(?:dots?|agente?s?|asistentes?|assistants?|assistent[ei]?)\b|도트|에이전트/iu,
  coding: /\b(?:repositorios?|dépôt|c[oó]digo|repos?|repository|code|codice|github)\b|코드|저장소/iu,
  organizations: /organiza|organisation|organizza|조직/iu,
  admin: /admin|administr|verwalten|관리자/iu,
  platform: /platform|plataforma|plateforme|piattaforma|플랫폼/iu,
  settings:
    /ajustes|configura|contrase|seguridad|backup|restore|recover|settings|password|param[eè]tr|r[eé]glage|sauvegarde|impostaz|einstellung|sicherung|모델|설정|백업/iu,
} as const;

function commandText(text: string) {
  return text
    .trim()
    .replace(/^¿/u, '')
    .replace(/^(?:por favor|please|bitte|s['’]il te plaît|per favore)[, ]+/iu, '')
    .replace(/^(?:puedes|podrías|can you|could you|peux-tu|puoi|kannst du)\s+/iu, '');
}

const stopSchedule =
  /^(?:cancela\w*|pausa\w*|det[eé]n|reanuda|modifica|cambia|edita|cancel|stop|pause|resume|edit|change|annule|annulla|modifie|stoppe|pausiere|ändere)\b|취소|중지|변경/iu;

export function suggestedArea(input: string) {
  const text = commandText(input);
  if (projectAccessRequest(text) && areas.projects.test(text)) return 'projects';
  if (
    /necesita mi atenci[oó]n|needs my attention|mon attention|mia attenzione|meine aufmerksamkeit|내 확인/iu.test(
      text,
    )
  )
    return 'approvals';
  if (!managementRequest(text)) return;
  if (stopSchedule.test(text) && (recurrence(text) || areas.automations.test(text))) return 'automations';
  if (
    /^(?:dame|haz|make|crea|create)\s+(?:una? |an? )?(?:receta|idea|lista|ejemplo|resumen|historia|recipe|idea|list|example|summary|story)s?\b/iu.test(
      text,
    )
  )
    return;
  if (wantsCreation(text) && areas.agents.test(text)) return 'agents';

  if (areas.store.test(text)) return 'store';
  if (areas.coding.test(text)) return 'coding';
  if (
    /^(?:recupera|busca|encuentra|find|search|retrieve|retrouve|cherche|cerca|ritrova|suche|finde)\s|찾아/iu.test(
      text.trim(),
    ) &&
    !areas.projects.test(text) &&
    !/\b(?:internet|online|web|google|información|information|noticias|news)\b/iu.test(text)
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
  const command = commandText(text);
  if (
    /^(?:quiero (?:hacer|restaurar)|hacer|back up|restore|sauvegarder|ripristina|sichern)\b/iu.test(
      command,
    ) &&
    areas.about.test(command)
  )
    return true;
  return /^(?:recupera|encuentra|compara|enséña|enseña|compare|search|retrieve|retrouve|cherche|cerca|ritrova|suche|finde|cre[aá]|haz|guarda|archiva|cancela|pausa|reanuda|muestra|ver|abre|abrir|configura|conecta|desconecta|cambia|edita|revisa|gestiona|programar?|busca|crear|guardar|mostrar|cancelar|create|make|save|cancel|pause|resume|show|view|open|configure|connect|disconnect|change|edit|manage|review|schedule|find|crée|ouvre|affiche|montre|enregistre|annule|reprends|modifie|apri|mostra|salva|annulla|riprendi|modifica|erstelle|öffne|zeige|speichere|pausiere|ändere|starte|stoppe)(?:me)?(?:\s|$)|(?:열어|만들|보여|저장|변경|취소|설정|일시중지|재개|확인)/iu.test(
    command,
  );
}

export function wantsCreation(text: string) {
  return /(?:pide|solicita|request|ask for|demande|chiedi|bitte um).{0,30}(?:revisi[oó]n|review|révision|revisione|prüfung)|^(?:cre[aá]r?|haz|create|make|crée|erstelle)(?:me)?\s|만들/iu.test(
    commandText(text),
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

function recurrence(text: string) {
  const s = scheduleText(text);
  return (
    /\b(?:semanal(?:mente)?|weekly|hebdomadaire|settimanale|wochentlich|cada semana|every week|each week|chaque semaine|ogni settimana|jede woche)\b|매주/u.test(
      s,
    ) ||
    (mentionedWeekdays(s).length > 0 &&
      /\b(?:cada|todos los|every|each|chaque|tous les|ogni|jeden|jeder)\s/u.test(s))
  );
}

export function weeklyRequest(input: string) {
  const command = commandText(input);
  if (!recurrence(command) || stopSchedule.test(command)) return false;
  const s = scheduleText(command);
  if (/\b(?:ejemplo|example|exemple|esempio|beispiel)\b|예시|예제/u.test(s)) return false;
  if (
    /^(?:no|never|don't|do not|ne|non|nicht|que|como|cuando|por que|what|how|when|why|quand|comment|cosa|come|wie|was|wann)\b|하지 마|하지마|인가요|무엇/u.test(
      s,
    )
  )
    return false;
  if (
    /\b(?:programa(?:r|me)?|agendar?|recuerdame|avisame|dame|envia(?:me)?|prepara(?:me)?|haz(?:lo)?|repite|schedule|remind|send|give|repeat|planifie|rappelle|envoie|donne|programma|ricorda(?:mi)?|invia(?:mi)?|dammi|plane|erinnere|sende|gib)\b|예약|알려|보내|추천해/u.test(
      s,
    )
  )
    return true;
  return (
    !/[?？]/u.test(command) &&
    /^(?:cada|todos los|every|each|chaque|tous les|ogni|jeden|jeder)\s|^(?:\d+주 동안 )?매주/u.test(s)
  );
}

export function searchTerms(text: string) {
  return commandText(text)
    .replace(
      /^(?:recupera|busca|encuentra|find|search(?: for)?|retrieve|retrouve|cherche|cerca|ritrova|suche|finde)\s+(?:(?:la|el|las|los|mi|my|the|le|les|il|die|den|das)\s+)?/iu,
      '',
    )
    .replace(/(?: del | de la | from | about | du | sul | vom ).*|찾아.*$/iu, '')
    .trim()
    .slice(0, 160);
}
