// The shapes Wordlight's parts pass to each other, for type checking only (npm run typecheck). The app never loads
// this file and it is in no package, ZIP or upload.
//
// Everything is under the global name WL, so a file says {WL.LiveState} in a comment with no import. Keep it that way:
// an import of this file, even in a comment, looks to the package builder and to Refresh like a module to fetch.
//
// Where a shape has variants it is a union told apart by a tag: a slide by `type`, a command by `action`, an OBS message
// by `op`, a tab's message by `type`. The live streams have no tag in their data, so each is told apart by its event name
// (PhoneEvent, StudioEvent) and then by which field it carries.
declare namespace WL {
 // ---- The screen ----
 interface VersePoint { bookId: string; chapter: number; verse: number }
 interface SongPart { entryId: string; songId?: string; title: string; section: string; kind: string; number: any; position: number; part?: any }
 /** A word explained on a study slide. */
 interface Note { id?: string; word: string; meaning?: string; original?: string; transliteration?: string; strong?: string; color?: string; emphasis?: string; slideId?: string; bold?: boolean; italic?: boolean }
 interface SlideCommon {
  id: string; text: string; title: string; reference: string; translation: string;
  /** Which page of its item this is, from 1, and how many there are. */
  page: number; pages: number;
  // A field of another kind of slide reads as undefined, so a slide can be asked without checking its type first.
  versePoint?: VersePoint; second?: { text: string; translation: string }; note?: Note; song?: SongPart;
  sourceId?: string; heading?: string; subtitle?: string; format?: Record<string, any>;
 }
 interface PassageSlide extends SlideCommon { type: 'passage' }
 interface StudySlide extends SlideCommon { type: 'study'; note: Note }
 /** A text slide, a picture, or one part of a song (then `song` is set). */
 interface TextSlide extends SlideCommon { type: 'text'; heading: string; subtitle: string; format: Record<string, any> }
 type Slide = PassageSlide | StudySlide | TextSlide;

 interface Highlight { word: string; color: string; emphasis?: string; slideId?: string; bold?: boolean; italic?: boolean }
 interface Style {
  theme: string; font: string; fontSize: number; brand: string; accent: string; fit: boolean; fitPadding: number;
  scriptureAttribution: string; secondAttribution: string; backgroundAssetId: string; backgroundDim: number;
  referenceSize: number; lowerReferenceSize: number; referenceColor: string; bold: boolean; italic: boolean;
  highlightWords: string[]; highlights: Highlight[];
 }
 type Timer = ReturnType<typeof import('./dist/timer.mjs').cleanTimer>;
 type LowerThird = ReturnType<typeof import('./dist/lowerthird.mjs').cleanLowerThird>;
 type Graphics = ReturnType<typeof import('./dist/graphics.mjs').cleanGraphics>;
 interface Standby { id: string; label: string; assetId: string; obsScene: string }

 /** What is on screen. `updated` is its number: it only ever goes up, and every change gets a new one. */
 interface LiveState {
  schema: number; slides: Slide[]; index: number; style: Style; updated: number;
  /** Hidden. blankBlack is a Blackout, and means something only while blank is on. */
  blank: boolean; blankBlack?: boolean;
  /** Clear words: the background stays and the words go. Never on together with blank. */
  clearText?: boolean;
  timer?: Timer; lowerThird?: LowerThird; graphics?: Graphics; standby?: Standby;
  showId?: string; showTitle?: string; sceneId?: string; sceneName?: string;
  /** The Bible version of the verses on screen when it is known, so the next verse comes from the same one. */
  bibleVersion?: string;
 }
 /** The parts of the screen that are numbered apart, so that a press made from an older copy can still be good. */
 type LivePart = 'screen' | 'look' | 'timer' | 'lowerThird' | 'graphics' | 'standby';
 /** A small change to the screen: only the fields that change. It fits the screen numbered `base` and makes `updated`. */
 interface LiveOp {
  base?: number; updated?: number; index?: number; blank?: boolean; blankBlack?: boolean; clearText?: boolean;
  timer?: any; lowerThird?: any; graphics?: any; standby?: any; slides?: undefined;
  highlights?: { highlights: Highlight[]; highlightWords: string[] };
 }
 interface ServerState { app: 'wordlight'; library: any; draft: any; live: LiveState }

 // ---- Companion to studio and output pages: /api/events ----
 /** Which run of Wordlight is speaking, and the revisions of what changes beside the slide. */
 interface Revs { sessionId: string; stageRev: number; cameraOnlyRev: number }
 interface Viewers { studio: number; output: number; lower: number; graphics: number; projector: number; window: number }
 /** The first message on a stream, and any later one that carries the whole screen. */
 interface WholeScreenData extends Partial<Revs> { live: LiveState; serverNow?: number; settings?: any; build?: string; cid?: string; obs?: ObsStatus; viewers?: Viewers; cameraOnly?: boolean; saveProblem?: boolean }
 interface ScreenChangeData extends Partial<Revs> { liveOp: LiveOp }
 type StudioData =
  | WholeScreenData
  | ScreenChangeData
  | { settings: any }
  | { viewers: Viewers }
  | { obs: ObsStatus }
  | { cameraOnly: boolean } & Revs
  | { librarySaved: { savedAt: number; writeId: string } }
  | { libraryRestored: true; savedAt: number }
  | { saveProblem: boolean }
  | { reload: 'projector' };
 /** Every few seconds: the number and state of the screen (b hidden, k black, c words cleared), so a page that missed a change notices. */
 interface Ping { u: number; b: boolean; k: boolean; c: boolean }
 type StudioEvent = { event: 'message'; data: StudioData } | { event: 'ping'; data: Ping & Revs };
 /** StudioData as a page reads it, before it knows which one came: any field may be there. */
 interface AnyStudioData extends Partial<Omit<WholeScreenData, 'live'>> { live?: LiveState; liveOp?: LiveOp; librarySaved?: { savedAt: number; writeId: string }; libraryRestored?: boolean; savedAt?: number; reload?: string }
 /** An output page's answer: the screen it has drawn. */
 interface OutputAck { cid: string; updated: number; hidden: boolean }
 /** An output page as the companion keeps it, to tell one that draws from one that has frozen. Times are performance.now(). */
 interface OutputPage { view: string; isProjector: boolean; isWindow: boolean; counted: boolean; ackCapable: boolean; acked: boolean; ackHidden: boolean; ackUpdated: number; lastAckMono: number; behindMono: number }

 // ---- Between this browser's own tabs: BroadcastChannel 'wordlight-screen-v1' ----
 type TabMessage = { type: 'live'; live: LiveState; sessionId?: string } | { type: 'who' } | { type: 'here' };

 // ---- Companion and phone remote: /remote/api ----
 type LiveSummary = ReturnType<typeof import('./remote-server.mjs').liveSummary>;
 /** The screen as a phone shows it. */
 interface PhoneScreen extends LiveSummary { sessionId: string; outputs: any; outputsRev: number; stageMessage: any; stageRev: number; cameraOnly: boolean; cameraOnlyRev: number; backTo: string }
 type PhoneEvent =
  | { event: 'message'; data: PhoneScreen }
  | { event: 'ping'; data: Ping & { o: number } }
  | { event: 'shows'; data: { showsVersion: number } }
  | { event: 'settings'; data: 1 };
 /** What a phone asks for. `id` makes a repeat after a network drop harmless; `base` is the screen it was pressed on,
  * and `seen` what the phone showed of the item it sends. */
 type PhoneCommand = { id?: string; base?: number; seen?: any } & (
  | { action: 'next' | 'previous' }
  | { action: 'verse'; delta: 1 | -1 }
  | { action: 'goto'; index: number; slideId: string }
  | { action: 'word'; word: string }
  | { action: 'clearWords' | 'back' }
  | { action: 'bible'; reference: string; version: string; context?: VersePoint | null }
  | { action: 'song'; songId: string; position?: number; section?: string; line?: string; modified?: any; arrangement?: any }
  | { action: 'text'; heading: string; body: string }
  | { action: 'send'; showId: string; sceneId: string; slideId: string }
  | { action: 'blank'; blank: boolean }
  | { action: 'blackout'; black: boolean }
  | { action: 'clear-text'; clear: boolean }
  | { action: 'camera-only'; on: boolean }
  | { action: 'standby'; presetId: string; hideNow?: boolean }
  | { action: 'timer'; timer: string }
  | { action: 'timer-set'; minutes: string; until: string; mode: string }
  | { action: 'lower-third'; visible: boolean }
  | { action: 'graphics'; element: string; visible: boolean; text?: string; title?: string; subtitle?: string }
  | { action: 'graphics-saved'; graphic: string; visible: boolean }
  | { action: 'stage'; message?: string; hidden?: boolean; flash?: boolean }
  | { action: 'mark'; label: string }
 );

 // ---- Companion and OBS: obs-websocket v5, told apart by op ----
 type ObsMessage =
  | { op: 0; d: { rpcVersion?: number; authentication?: { salt: string; challenge: string } } }
  | { op: 1; d: { rpcVersion: 1; eventSubscriptions: number; authentication?: string } }
  | { op: 2; d: { negotiatedRpcVersion?: number } }
  | { op: 5; d: { eventType: string; eventData?: Record<string, any> } }
  | { op: 6; d: { requestType: string; requestId: string; requestData?: Record<string, any> } }
  | { op: 7; d: { requestType?: string; requestId: string; requestStatus?: { result: boolean; code?: number; comment?: string }; responseData?: Record<string, any> } };
 interface ObsStatus {
  enabled: boolean; autoPaused: boolean; pauseRestored: boolean; sceneMismatch: { current: string; expected: string } | null;
  url: string; hasPassword: boolean; connected: boolean; connecting: boolean; synced: boolean; currentScene: string;
  scenes: string[]; rules: Record<string, string>; lastError: string;
 }

 /** A route's answer: the HTTP status and the JSON that goes with it. */
 interface Answer { code: number; body: any }
 /** An error that carries an HTTP status (ours) or a code (Node's). */
 interface CodedError extends Error { status?: number; code?: string }
}

// The phone page (dist/remote.mjs) is served at /remote, where './remote/x.mjs' is the address of dist/x.mjs.
declare module '*/remote/timer.mjs' {
 export const timerSigned: typeof import('./dist/timer.mjs').timerSigned;
 export const timerState: typeof import('./dist/timer.mjs').timerState;
 export const formatTimer: typeof import('./dist/timer.mjs').formatTimer;
}
declare module '*/remote/phonetic.mjs' {
 export const highlightRanges: typeof import('./dist/phonetic.mjs').highlightRanges;
}
