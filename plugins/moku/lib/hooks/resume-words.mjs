/**
 * Session words: whether the person commands to save the sessions ("сохрани сессии", "save my sessions") or to have
 * the saved ones back ("востонови все 4 моку сесии", "restor my sesions"), typed fast and with typos.
 *
 * One concern: read the person's own words as a direct command, and only as one. Both answers lead to work on the
 * app's real sessions, so a doubt counts as "no": a missed command costs one more message, a false one reopens
 * sessions the person had put away.
 *
 * A command is a clause that starts with the verb in its command form, then only words that describe the sessions,
 * then the sessions. Before the verb only small words may stand (please, now, "load the moku skill and"). So a
 * mention ("the lane continues sessions"), a question, a quote, a report of what someone said, a condition ("if it
 * crashes, restore the sessions"), one single session and a long text are not commands. Sessions that belong to the
 * app being built (the sessions table, сессии пользователей) are not the person's sessions.
 *
 * "continue", "продолжи" and "открой" are left out on purpose: they are said of ordinary work.
 *
 * Words are compared lower-cased, with `ё` as `е` and a letter typed twice read once, so "сессии" and "сесии" are one
 * word. Every list below goes through the same reading.
 */

/** A message longer than this is about something else, whatever it mentions. */
const MAX_WORDS = 40;

/** How many words may stand between the verb and the sessions. */
const WINDOW = 7;

/** Verbs in their command form. An infinitive is a command only as the whole request ("восстановить сессии"). */
const RESTORE = { command: words("восстанови восстановите восстанавливай восстанавливайте верни верните подними поднимите разверни разверните возобнови возобновите restore resume reopen recover"), infinitive: words("восстановить вернуть поднять развернуть возобновить") };
const SAVE = { command: words("сохрани сохраните сохраняй сохраняйте запомни запомните save checkpoint"), infinitive: words("сохранить сохранять запомнить") };

/** Verbs that save only with the word for a checkpoint: "сделай чекпоинт всех сессий", "make a checkpoint of my sessions". */
const MAKE = { command: words("сделай сделайте делай создай создайте make create do"), infinitive: words("сделать создать") };
const CHECKPOINT_STEMS = words("чекпоинт чекпойнт чекпонт checkpoint сохранен сохранн");

/** Words that may stand before the verb. */
const OPENERS = new Set(words("да ок окей ладно хорошо теперь сейчас сразу а и я ну так тогда давай просто снова опять срочно пожалуйста плиз привет клод ок okay ok yes now then and so please just hey hi again claude"));
const SIGNED_IN = /^(пере|за|раз)?логин/;

/** Words that may stand between the verb and the sessions. */
const DESCRIBE = words("все всех мои моих наши эти ка мне назад обратно пожалуйста открытые открытых сохраненные сохраненных активные активных активн прошлые старые последние моку клод для список где из приложения чекпоинта чекпоинты please all my our the these of for a an where back open saved active previous last old moku claude app desktop checkpoint");

/** Words that make a clause before the comma a condition, a requirement or somebody's words. */
const NOT_A_REQUEST = new Set(words("if when whenever once after unless should must would shall hook said says told wrote если когда после должен должна должно должны хук сказал сказала говорит написал написала пишет"));

/** The next word that makes the sessions a part of the app being built, or the clause a statement about them. */
const APP_WORDS = /^(cokie|table|storage|store|token|timeout|midleware|api|endpoint|tl$|ids?$|user|player|feature|buton|comand|hint|hok|bug|page|screen|list|is$|does|doesn|did|fail|work|broke|not$|later|пользовател|игрок|логин|авториз|куки|таблиц|токен|юзер|клиент|кнопк|экран|команд|подсказк|хук|не$|нельзя|потом|позже|работают|слома)/;
const STORAGE_WORDS = /^(database|db$|redis|cokie|localstorage|storage|disk|table|баз[аыуе]$|бд$|редис|куки|таблиц|хранилищ)/;

/** The word for sessions. A single one ("сессию") is not the set a checkpoint holds. */
const RU_SESSIONS = /^(се|си|са)с[иыийяюь]/;
const RU_ONE_SESSION = /^(се|си|са)с(ию|ией)$/;
const EN_SESSIONS = /^ses+i?on?s$|^sesions$|^sesisons$|^sessoins$/;

/** Endings of forms that tell or promise and do not command: восстановил, восстановит, restored, resumes. */
const TELLING = /(л|ла|ло|ли|т|м|в|ю|на|но|ны|ся|s|d|ing|er|y)$/;

/**
 * The prompt as words: lower case, `ё` as `е`, a letter typed twice or more read once, anything else a space.
 *
 * @param {string} text
 * @returns {string[]}
 * @example
 * words("Восстанови СЕССИИ!"); // ["востанови", "сеси"]
 */
export function words(text) {
  return text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/(\p{L})\1+/gu, "$1")
    .split(" ")
    .filter(Boolean);
}

/**
 * Whether the person commands to have the saved sessions back.
 *
 * @param {string} text the person's own words (`typedText`)
 * @returns {boolean}
 * @example
 * asksToResume("востонови все 4 моку сесии"); // true
 * asksToResume("сессия восстановилась?"); // false
 */
export function asksToResume(text) {
  return clauses(text).some(
    (clause) =>
      runsRails(clause, "resume-checkpoint") ||
      commands(clause, (word, form) => isVerb(word, RESTORE[form])) ||
      // "bring my sessions back": the verb needs its "back"
      (words(clause).includes("back") && commands(clause, (word) => word === "bring" || word === "get")),
  );
}

/**
 * Whether the person commands to save the sessions.
 *
 * @param {string} text the person's own words (`typedText`)
 * @returns {boolean}
 * @example
 * asksToSave("сохрани сесии"); // true
 * asksToSave("сохрани сессии пользователей в базу"); // false
 */
export function asksToSave(text) {
  return clauses(text).some(
    (clause) =>
      runsRails(clause, "checkpoint") ||
      commands(clause, (word, form) => isVerb(word, SAVE[form])) ||
      (words(clause).some(isCheckpoint) && commands(clause, (word, form) => isVerb(word, MAKE[form], 5))),
  );
}

/**
 * The parts of a message that may hold a command: no quotes, no paths, no questions, nothing of a long text, and no
 * part that follows a condition or somebody's words in the same sentence.
 *
 * @param {string} text
 * @returns {string[]}
 */
function clauses(text) {
  if (text.split(/\s+/).filter(Boolean).length > MAX_WORDS) return [];

  const own = text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/^\s*>.*$/gm, " ")
    .replace(/«[^»\n]*(»|$)|“[^”\n]*(”|$)|„[^“”\n]*([“”]|$)|"[^"\n]*("|$)|`[^`\n]*(`|$)/gm, " ")
    .replace(/(^|\s)'[^'\n]*'(?=\s|[.,!?]|$)/gm, " ")
    .replace(/\S*\/\S*/g, " ");

  return (own.match(/[^.!?;\n]+[.!?;\n]*/g) ?? [])
    .filter((sentence) => !/[.!;\s]*\?/.test(sentence))
    .flatMap((sentence) => {
      const parts = sentence.split(/,|\s[-–—]\s/);
      const stop = parts.findIndex((part) => words(part).some((word) => NOT_A_REQUEST.has(word)));

      return stop < 0 ? parts : parts.slice(0, stop);
    });
}

/**
 * Whether a clause is the rails command itself: "run moku-rails checkpoint".
 *
 * @param {string} clause
 * @param {string} command
 * @returns {boolean}
 */
function runsRails(clause, command) {
  return new RegExp(`^\\s*(?:(?:please|now|run|пожалуйста|выполни|запусти)\\s+)*moku-rails\\s+${command}(?:\\s+--.*|\\s+(?:please|now|пожалуйста))?[\\s.!;]*$`, "i").test(clause);
}

/**
 * Whether a clause starts with a verb the test accepts, followed by the sessions and nothing foreign between.
 *
 * @param {string} clause
 * @param {(word: string, form: "command" | "infinitive") => boolean} verb
 * @returns {boolean}
 */
function commands(clause, verb) {
  const spoken = words(clause);
  const afterSkill = skillOpenerEnd(spoken);
  let at = afterSkill;
  // The sessions may come first: "все сессии восстанови"
  let isNamed = false;
  while (at < spoken.length && !verb(spoken[at], "command") && !verb(spoken[at], "infinitive") && (OPENERS.has(spoken[at]) || SIGNED_IN.test(spoken[at]) || describes(spoken[at]) || isSessions(spoken[at]))) {
    isNamed ||= isSessions(spoken[at]);
    at += 1;
  }
  if (at >= spoken.length) return false;

  const isCommand = verb(spoken[at], "command");
  if (!isCommand && !verb(spoken[at], "infinitive")) return false;
  if (isNamed) return isCommand && spoken.slice(at + 1).every((word) => describes(word) || OPENERS.has(word));

  const after = spoken.slice(at + 1);
  const sessions = after.findIndex(isSessions);
  if (sessions < 0 || sessions > WINDOW || !after.slice(0, sessions).every((word) => describes(word) || isCheckpoint(word))) return false;

  const tail = after.slice(sessions + 1);
  if (APP_WORDS.test(tail[0] ?? "") || tail.slice(0, 4).some((word) => STORAGE_WORDS.test(word))) return false;

  return isCommand || tail.length === 0 || afterSkill > 0;
}

/**
 * Where the words after "load the moku skill and" start, or 0 when the clause does not open that way.
 *
 * @param {string[]} spoken
 * @returns {number}
 */
function skillOpenerEnd(spoken) {
  const skill = spoken.slice(0, 7).findIndex((word) => /^(скил|skil)/.test(word));
  const isLoaded = skill > 0 && spoken.slice(0, skill).some((word) => word === "load" || word === "use" || ["загрузи", "загружай", "загрузить"].some((form) => distance(word, form) <= 1));
  if (!isLoaded) return 0;

  let end = skill + 1;
  while (["и", "что", "бы", "чтобы", "and", "to"].includes(spoken[end])) end += 1;

  return end;
}

/**
 * A verb as written, or one letter off when it is long enough and does not read as another form of it.
 *
 * @param {string} word
 * @param {string[]} forms
 * @param {number} [fuzzyFrom] the shortest form a typo is allowed in
 * @returns {boolean}
 */
function isVerb(word, forms, fuzzyFrom = 7) {
  if (forms.includes(word)) return true;

  return !TELLING.test(word) && forms.some((form) => form.length >= fuzzyFrom && distance(word, form) <= 1);
}

/**
 * A word that only describes the sessions: which, how many, whose.
 *
 * @param {string} word
 * @returns {boolean}
 */
function describes(word) {
  return /^\d+$/.test(word) || DESCRIBE.some((known) => word === known || (known.length >= 6 && distance(word, known) <= (known.length >= 8 ? 2 : 1)));
}

/**
 * @param {string} word
 * @returns {boolean}
 */
function isCheckpoint(word) {
  return CHECKPOINT_STEMS.some((stem) => distance(word.slice(0, stem.length), stem) <= 1);
}

/**
 * @param {string} word
 * @returns {boolean}
 */
function isSessions(word) {
  if (RU_ONE_SESSION.test(word)) return false;

  return RU_SESSIONS.test(word) || EN_SESSIONS.test(word) || (word.length >= 7 && word.endsWith("s") && distance(word, "sesions") <= 1);
}

/**
 * The edit distance of two words: letters inserted, deleted, replaced or two neighbours swapped.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function distance(a, b) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }

  return rows[a.length][b.length];
}
