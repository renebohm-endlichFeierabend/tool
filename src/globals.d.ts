// Von vite.config.ts gesetzt (define): true, wenn für das Cockpit gebaut.
declare const __MARKE__: 'lfsm' | 'ef';
// Von vite.config.ts gesetzt (define): Verhalten je Marke, siehe marke.config.ts (MarkeKonfig).
declare const __MARKE_KONFIG__: {
  sync: 'onedrive' | null;
  webuntisBruecke: string;
  webuntisSchuleWaehlbar: boolean;
  impressumUrl: string;
  datenschutzUrl: string; nutzungUrl: string;
  kurseQuelle: string | null;
  kurseSeite: string | null;
};
