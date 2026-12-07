<?php
/**
 * WebUntis-Brücke des Feierabend-Notenbuchs (für Lehrkräfte ohne Cockpit).
 *
 * Läuft auf dem Webspace der Schule (Strato). Das Notenbuch im Browser schickt WebUntis-Benutzername und
 * -Passwort der Lehrkraft zusammen mit einem Auftrag hierher; das Skript meldet sich damit bei WebUntis an,
 * führt den Auftrag aus und antwortet. Es speichert und protokolliert nichts: keine Passwörter, keine Noten,
 * keine Namen. Die Daten des Notenbuchs bleiben im Browser der Lehrkraft.
 *
 * Aufträge (POST, JSON):
 *   {"aktion":"pruefen"}                         Anmeldung testen
 *   {"aktion":"kurse"}                           eigener Unterricht (lessonlist.do?my=true)
 *   {"aktion":"schueler","lsId":123}             Schülerliste eines Unterrichts
 *   {"aktion":"matrix","lsId":123}               Noten, Notenarten, Prüfungen, Notenschlüssel
 *   {"aktion":"eintragen","lsId":123,"eintraege":[...]}   Noten eintragen, danach Kontrolle an der Matrix
 * Klassenbuch (seit 2026-12-07, auf der Spielwiese erprobt):
 *   {"aktion":"stundenplan","von":"2026-12-07","bis":"2026-12-11"}   eigene Stunden
 *   {"aktion":"stunde","ttid":123}               Klassenbuch einer Stunde: Schüler, Abwesenheiten, Lehrstoff, Einträge
 *   {"aktion":"abwesend","ttid":123,"studentId":7}            Schüler für die ganze Stunde abwesend
 *   {"aktion":"verspaetet","ttid":123,"studentId":7,"minuten":10}  Verspätung (Abwesenheit vom Stundenbeginn an)
 *   {"aktion":"anwesend","ttid":123,"studentId":7}            Abwesenheit dieser Stunde löschen
 *   {"aktion":"kontrolliert","ttid":123}         „Abwesenheiten kontrolliert“
 *   {"aktion":"lehrstoff","ttid":123,"text":"…"}
 *   {"aktion":"eintrag","ttid":123,"studentIds":[7],"text":"…"}  Klassenbucheintrag
 *   {"aktion":"eintrag_loeschen","ttid":123,"eintragId":5}
 *   {"aktion":"gruende"}                         Abwesenheitsgründe der Schule
 *   {"aktion":"grund","ttid":123,"studentId":7,"grundId":18}   Grund einer Abwesenheit dieser Stunde (-1 = keiner)
 * Schreibende Klassenbuch-Aufträge antworten mit der frisch gelesenen Stunde (Kontrolle).
 * jeweils mit "benutzer" und "passwort".
 *
 * Gleicher Ablauf wie cockpit/webuntis.py (Cockpit auf ReneLXC), dort ist er dokumentiert und erprobt.
 * Server und Schule sind fest eingetragen, damit das Skript kein offener Weiterleiter ist.
 */
declare(strict_types=1);

// Für lokale Tests gegen die Spielwiese lassen sich Server und Schule über Umgebungsvariablen setzen
// (NB_WU_SERVER, NB_WU_SCHULE, NB_HERKUNFT). Auf dem Webspace sind sie nicht gesetzt; dann gilt der feste Eintrag.
define('WU_SERVER', getenv('NB_WU_SERVER') ?: 'liebfrauenschule-grefrath.webuntis.com');
define('WU_SCHULE', getenv('NB_WU_SCHULE') ?: 'liebfrauenschule-grefrath');
define('ERLAUBTE_HERKUNFT', array_values(array_filter([
    'https://renebohm-endlichfeierabend.github.io',
    'https://endlich-feierabend-ki.de',
    getenv('NB_HERKUNFT') ?: '',
])));
const MAX_ANFRAGE = 300000;          // Bytes
const MAX_EINTRAEGE = 60;
const ANFRAGEN_JE_MINUTE = 40;       // je Absender

// ---------- Rahmen: Herkunft, Methode, Drossel ----------

$herkunft = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($herkunft !== '' && in_array($herkunft, ERLAUBTE_HERKUNFT, true)) {
    header('Access-Control-Allow-Origin: ' . $herkunft);
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
    header('Access-Control-Max-Age: 600');
}
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

function antwort(array $daten, int $code = 200): never {
    http_response_code($code);
    echo json_encode($daten, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    antwort(['fehler' => 'Nur POST.'], 405);
}
if ($herkunft !== '' && !in_array($herkunft, ERLAUBTE_HERKUNFT, true)) {
    antwort(['fehler' => 'Herkunft nicht erlaubt.'], 403);
}

function drossel(): void {
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'x';
    $datei = sys_get_temp_dir() . '/nb-wu-' . hash('sha256', $ip . __FILE__) . '.json';
    $jetzt = time();
    $zeiten = [];
    if (is_file($datei)) {
        $zeiten = json_decode((string)@file_get_contents($datei), true) ?: [];
    }
    $zeiten = array_values(array_filter($zeiten, fn($t) => is_int($t) && $jetzt - $t < 60));
    if (count($zeiten) >= ANFRAGEN_JE_MINUTE) {
        antwort(['fehler' => 'Zu viele Anfragen. Bitte eine Minute warten.'], 429);
    }
    $zeiten[] = $jetzt;
    @file_put_contents($datei, json_encode($zeiten), LOCK_EX);
}
drossel();

$roh = file_get_contents('php://input', false, null, 0, MAX_ANFRAGE + 1);
if ($roh === false || strlen($roh) > MAX_ANFRAGE) {
    antwort(['fehler' => 'Anfrage zu groß.'], 413);
}
$auftrag = json_decode($roh, true);
if (!is_array($auftrag)) {
    antwort(['fehler' => 'Ungültige Anfrage.'], 400);
}
$benutzer = trim((string)($auftrag['benutzer'] ?? ''));
$passwort = (string)($auftrag['passwort'] ?? '');
if ($benutzer === '' || $passwort === '' || strlen($benutzer) > 100 || strlen($passwort) > 200) {
    antwort(['fehler' => 'WebUntis-Benutzername und Passwort fehlen.'], 400);
}

// ---------- WebUntis-Sitzung ----------

final class UntisFehler extends RuntimeException {}

final class Sitzung {
    private $c;
    private string $basis;
    private string $csrf = '';
    private string $tenant = '';
    private string $jwt = '';

    public function __construct(private string $benutzer, private string $passwort) {
        $this->basis = 'https://' . WU_SERVER . '/WebUntis';
        $this->c = curl_init();
        curl_setopt_array($this->c, [
            CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 5,
            CURLOPT_TIMEOUT => 40, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_COOKIEFILE => '',
            CURLOPT_USERAGENT => 'Mozilla/5.0 (feierabend-notenbuch)', CURLOPT_HEADER => false,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
        ]);
        $this->anmelden();
    }

    private function roh(string $methode, string $url, array $kopf = [], ?string $inhalt = null): array {
        curl_setopt($this->c, CURLOPT_URL, $url);
        curl_setopt($this->c, CURLOPT_CUSTOMREQUEST, $methode);
        curl_setopt($this->c, CURLOPT_POSTFIELDS, $inhalt);
        if ($methode === 'GET') {
            curl_setopt($this->c, CURLOPT_HTTPGET, true);
        }
        curl_setopt($this->c, CURLOPT_HTTPHEADER, $kopf);
        $text = curl_exec($this->c);
        if ($text === false) {
            throw new UntisFehler('WebUntis ist nicht erreichbar.');
        }
        return [(int)curl_getinfo($this->c, CURLINFO_RESPONSE_CODE), (string)$text,
                (string)curl_getinfo($this->c, CURLINFO_CONTENT_TYPE)];
    }

    private function anmelden(): void {
        $this->roh('GET', $this->basis . '/?school=' . rawurlencode(WU_SCHULE));
        [, $text] = $this->roh('POST', $this->basis . '/j_spring_security_check', ['Accept: application/json'],
            http_build_query(['school' => WU_SCHULE, 'j_username' => $this->benutzer,
                              'j_password' => $this->passwort, 'token' => '']));
        $j = json_decode($text, true);
        if (!is_array($j) || ($j['state'] ?? '') !== 'SUCCESS') {
            throw new UntisFehler('Anmeldung bei WebUntis fehlgeschlagen. Benutzername oder Passwort prüfen.');
        }
        [, $seite] = $this->roh('GET', $this->basis . '/embedded.do?showSidebar=false');
        if (preg_match('/"csrfToken":"([^"]+)"/', $seite, $m)) {
            $this->csrf = $m[1];
        }
        if (preg_match('/"tenantId":"?(\d+)/', $seite, $m)) {
            $this->tenant = $m[1];
        }
    }

    /** Bearer-Token für die neuen REST-Aufrufe (Stundenplan); wird bei Bedarf einmal geholt. */
    private function bearer(): string {
        if ($this->jwt === '') {
            [$code, $t] = $this->roh('GET', $this->basis . '/api/token/new', ['Accept: */*']);
            $this->jwt = ($code === 200 && preg_match('/^[A-Za-z0-9._-]+$/', trim($t))) ? trim($t) : '';
        }
        return $this->jwt;
    }

    /** Sitzung bei WebUntis beenden (wie die Python-Brücke); Fehler sind egal, der Auftrag ist erledigt. */
    public function abmelden(): void {
        try { $this->roh('GET', $this->basis . '/j_spring_security_logout'); } catch (Throwable) { }
        $this->csrf = $this->tenant = '';
    }

    /** Formular der alten Weboberfläche abschicken (application/x-www-form-urlencoded). */
    public function formular(string $pfad, array $felder): string {
        [$code, $text] = $this->roh('POST', $this->basis . '/' . $pfad,
            ['Accept: application/json, text/html', 'Content-Type: application/x-www-form-urlencoded'],
            http_build_query($felder));
        if ($code >= 400) {
            throw new UntisFehler('WebUntis meldet einen Fehler (' . $code . ').');
        }
        if (str_contains(substr($text, 0, 5000), 'j_spring_security_check')) {
            throw new UntisFehler('WebUntis-Sitzung abgelaufen.');
        }
        return $text;
    }

    /** Wie formular(), aber mit fertig kodiertem Inhalt (für wiederholte Feldnamen wie studentIds). */
    public function formularRoh(string $pfad, string $inhalt): string {
        [$code, $text] = $this->roh('POST', $this->basis . '/' . $pfad,
            ['Accept: application/json, text/html', 'Content-Type: application/x-www-form-urlencoded'], $inhalt);
        if ($code >= 400) {
            throw new UntisFehler('WebUntis meldet einen Fehler (' . $code . ').');
        }
        return $text;
    }

    public function csrfSitzung(): string {
        return $this->csrf;
    }

    public function anfrage(string $methode, string $pfad, array $params = [], $body = null, bool $roh = false) {
        $url = $this->basis . '/' . $pfad . ($params ? '?' . http_build_query($params) : '');
        $kopf = ['Accept: application/json'];
        if ($this->tenant !== '') {
            $kopf[] = 'Tenant-Id: ' . $this->tenant;
        }
        if ($methode !== 'GET') {
            $kopf[] = 'Content-Type: application/json';
            $kopf[] = 'X-CSRF-TOKEN: ' . $this->csrf;
        }
        if (str_starts_with($pfad, 'api/rest/')) {
            $kopf[] = 'Authorization: Bearer ' . $this->bearer();
        }
        [$code, $text, $typ] = $this->roh($methode, $url, $kopf, $body === null ? null : json_encode($body));
        if ($roh) {
            if (str_contains(substr($text, 0, 5000), 'j_spring_security_check')) {
                throw new UntisFehler('WebUntis-Sitzung abgelaufen.');
            }
            return $text;
        }
        $j = json_decode($text, true);
        if (!is_array($j)) {
            throw new UntisFehler("WebUntis antwortet nicht mit JSON ($code).");
        }
        if ($code >= 400 || !empty($j['errors']) || !empty($j['isSessionTimeout'])) {
            throw new UntisFehler('WebUntis meldet einen Fehler (' . $code . ').');
        }
        return array_key_exists('data', $j) ? $j['data'] : $j;
    }
}

function text_aus(string $fragment): string {
    $fragment = preg_replace('~<tooltip>.*?</tooltip>|<script.*?</script>|<[^>]+>~s', ' ', $fragment);
    return trim(preg_replace('~\s+~u', ' ', html_entity_decode($fragment, ENT_QUOTES | ENT_HTML5, 'UTF-8')));
}

function datum_aus($wert): string {
    $s = (string)($wert ?? '');
    return strlen($s) === 8 ? substr($s, 0, 4) . '-' . substr($s, 4, 2) . '-' . substr($s, 6, 2) : '';
}

function datum_nach(string $iso): int {
    $d = DateTime::createFromFormat('!Y-m-d', $iso);
    if (!$d || $d->format('Y-m-d') !== $iso) {
        throw new UntisFehler('Ungültiges Datum.');
    }
    return (int)str_replace('-', '', $iso);
}

function kurse(Sitzung $s): array {
    $t = $s->anfrage('GET', 'lessonlist.do', ['my' => 'true'], null, true);
    $aus = [];
    preg_match_all('~<tr[^>]*>(.*?)</tr>~s', $t, $zeilen);
    foreach ($zeilen[1] as $tr) {
        if (!preg_match('~lessonstudentlist\?lsid=(\d+)~', $tr, $m)) {
            continue;
        }
        preg_match_all('~<td[^>]*>(.*?)</td>~s', $tr, $td);
        $zellen = array_map('text_aus', $td[1]);
        preg_match_all('~<tooltip>(.*?)</tooltip>~s', $tr, $tt);
        $tipps = array_map(fn($x) => html_entity_decode(trim($x), ENT_QUOTES | ENT_HTML5, 'UTF-8'), $tt[1]);
        if (count($zellen) < 6 || $zellen[2] !== 'Unterricht') {
            continue;
        }
        $klassen = ($tipps[0] ?? '') !== '' ? $tipps[0] : $zellen[3];
        if ($klassen === '' || mb_strlen($klassen) > 20 || $zellen[5] === 'AUFSICHT') {
            continue;
        }
        $aus[] = ['lsId' => (int)$m[1], 'klassen' => $klassen, 'gruppe' => $zellen[4], 'fach' => $zellen[5],
                  'fachname' => $tipps[1] ?? $zellen[5]];
    }
    return $aus;
}

function schuelerliste(Sitzung $s, int $lsId): array {
    $t = $s->anfrage('GET', 'lessonstudentlist.do', ['lsid' => $lsId, 'startDate' => date('Ymd')], null, true);
    preg_match_all('~<th[^>]*>(.*?)</th>~s', $t, $th);
    $kopf = array_map('text_aus', $th[1]);
    $iNach = array_search('Familienname', $kopf, true);
    $iVor = array_search('Vorname', $kopf, true);
    if ($iNach === false || $iVor === false) {
        throw new UntisFehler('Schülerliste hat ein unbekanntes Format.');
    }
    $iKl = array_search('Klasse', $kopf, true);
    $iAus = array_search('Austrittsdatum', $kopf, true);
    $aus = [];
    preg_match_all('~<tr[^>]*>(.*?)</tr>~s', $t, $zeilen);
    foreach ($zeilen[1] as $tr) {
        preg_match_all('~<td[^>]*>(.*?)</td>~s', $tr, $td);
        $zellen = array_map('text_aus', $td[1]);
        if (!preg_match('~studentId=(\d+)~', $tr, $m) || count($zellen) <= max($iNach, $iVor)) {
            continue;
        }
        $aus[] = ['id' => (int)$m[1], 'nachname' => $zellen[$iNach], 'vorname' => $zellen[$iVor],
                  'klasse' => $iKl !== false ? ($zellen[$iKl] ?? '') : '',
                  'austritt' => $iAus !== false ? ($zellen[$iAus] ?? '') : ''];
    }
    return $aus;
}

function matrix(Sitzung $s, int $lsId): array {
    $meta = $s->anfrage('GET', 'api/classreg/gradesmatrix/meta', ['lessonId' => $lsId]);
    $jahr = $meta['schoolyear']['id'];
    $daten = $s->anfrage('GET', 'api/classreg/gradesmatrix/data', ['lsId' => $lsId, 'schoolyearOrSemesterId' => $jahr]);
    $rows = $daten['rows'] ?? [];
    if (!$rows) {
        throw new UntisFehler('Der Unterricht hat keine Schüler.');
    }
    $ed = $s->anfrage('GET', 'api/classreg/grade/gradeEditor/meta', ['lessonId' => $lsId,
        'studentId' => $rows[0]['student']['id'], 'examId' => -1, 'gradeId' => -1, 'periodId' => -1]);
    $schemata = $ed['markSchemata'] ?? [];
    $schema = null;
    foreach ($schemata as $x) {
        if ($x['id'] === ($ed['defaultMarkSchemaId'] ?? null)) { $schema = $x; }
    }
    $schema ??= $schemata[0] ?? null;
    $schueler = [];
    foreach ($rows as $r) {
        $noten = [];
        foreach (($r['grades'] ?? []) as $g) {
            $noten[] = ['id' => $g['id'], 'examTypeId' => $g['examTypeId'], 'art' => $g['examType']['name'],
                        'examId' => ($g['exam']['id'] ?? null) ?: (($g['examId'] ?? null) ?: 0),
                        'note' => $g['mark']['name'], 'datum' => datum_aus($g['date'] ?? null),
                        'text' => $g['text'] ?? ''];
        }
        usort($noten, fn($a, $b) => [$a['datum'], $a['art']] <=> [$b['datum'], $b['art']]);
        $schueler[] = ['id' => $r['student']['id'], 'name' => $r['student']['name'], 'noten' => $noten];
    }
    $pruefungen = [];
    foreach (($daten['gradeColumns'] ?? []) as $c) {
        if (empty($c['exam'])) { continue; }
        $pruefungen[] = ['examId' => $c['exam']['id'], 'name' => $c['exam']['name'],
                         'datum' => datum_aus($c['exam']['date'] ?? null), 'examTypeId' => $c['examType']['id'],
                         'art' => ($c['examType']['longname'] ?? '') ?: $c['examType']['name']];
    }
    return [
        'lsId' => $lsId,
        'kurs' => $meta['lesson'] ?? null,
        'schuljahr' => $meta['schoolyear']['name'],
        'darfAnlegen' => (bool)($meta['canCreateGrade'] ?? false),
        'darfAendern' => (bool)($meta['canWriteGrade'] ?? false),
        'notenarten' => array_map(fn($e) => ['id' => $e['id'], 'name' => ($e['longname'] ?? '') ?: $e['name'],
            'kurz' => $e['name'], 'markSchemaId' => $e['markSchemaId']], $ed['examTypes'] ?? []),
        'pruefungen' => $pruefungen,
        'notenschluessel' => $schema ? ['id' => $schema['id'], 'name' => $schema['name'],
            'noten' => array_map(fn($m) => ['id' => $m['id'], 'name' => $m['name']], $schema['marks'])] : null,
        'schueler' => $schueler,
    ];
}

/** Wie eintragen() in cockpit/webuntis.py. Mit $probe werden die Aufrufe nur gebaut, nicht gesendet. */
function eintragen(Sitzung $s, int $lsId, array $eintraege, bool $probe = false): array {
    $vorher = matrix($s, $lsId);
    $pruefungen = array_column($vorher['pruefungen'], null, 'examId');
    $schl = $vorher['notenschluessel'] ?? throw new UntisFehler('Kein Notenschlüssel gefunden.');
    $marks = array_column($schl['noten'], 'id', 'name');
    $arten = array_column($vorher['notenarten'], null, 'id');
    $schueler = array_column($vorher['schueler'], null, 'id');
    $ergebnisse = [];
    $koerper = [];
    foreach ($eintraege as $i => $e) {
        $examId = (int)($e['examId'] ?? -1) ?: -1;
        if ($examId > 0 && isset($pruefungen[$examId])) {
            $e['examTypeId'] = $pruefungen[$examId]['examTypeId'];
            $e['datum'] = $pruefungen[$examId]['datum'];
            $eintraege[$i] = $e;
        }
        $sid = (int)($e['studentId'] ?? 0);
        $art = (int)($e['examTypeId'] ?? 0);
        $note = trim((string)($e['note'] ?? ''));
        $res = ['studentId' => $sid, 'name' => $schueler[$sid]['name'] ?? '?', 'note' => $note];
        try {
            if (!isset($schueler[$sid])) { throw new UntisFehler('Schüler gehört nicht zu diesem Unterricht'); }
            if (!isset($arten[$art])) { throw new UntisFehler('Unbekannte Notenart'); }
            if ($examId > 0 && !isset($pruefungen[$examId])) { throw new UntisFehler('Unbekannte Prüfung'); }
            if (!isset($marks[$note])) { throw new UntisFehler("Note „{$note}“ gibt es im Notenschlüssel nicht"); }
            $gradeId = (int)($e['gradeId'] ?? -1) ?: -1;
            if ($gradeId > 0 && !in_array($gradeId, array_column($schueler[$sid]['noten'], 'id'), true)) {
                throw new UntisFehler('Die zu ändernde Note gehört nicht zu diesem Schüler');
            }
            $body = ['periodId' => -1, 'gradeId' => $gradeId, 'studentId' => $sid, 'lessonId' => $lsId,
                     'examId' => $examId, 'examTypeId' => $art, 'markSchemaId' => $schl['id'],
                     'markId' => $marks[$note], 'text' => mb_substr((string)($e['text'] ?? ''), 0, 200),
                     'date' => datum_nach((string)($e['datum'] ?? ''))];
            if ($probe) {
                $koerper[] = $body;
                $res['status'] = 'probe';
            } else {
                $s->anfrage('POST', 'api/classreg/grade/grade', [], $body);
                $res['status'] = 'gesendet';
            }
        } catch (UntisFehler $f) {
            $res['status'] = 'fehler';
            $res['fehler'] = $f->getMessage();
        }
        $ergebnisse[] = $res;
    }
    if ($probe) {
        return ['ergebnisse' => $ergebnisse, 'aufrufe' => $koerper];
    }
    // Kontrolle: steht die Note jetzt so in WebUntis?
    $nachher = array_column(matrix($s, $lsId)['schueler'], null, 'id');
    foreach ($eintraege as $i => $e) {
        if ($ergebnisse[$i]['status'] !== 'gesendet') { continue; }
        $examId = (int)($e['examId'] ?? -1) ?: -1;
        $da = false;
        foreach ($nachher[(int)$e['studentId']]['noten'] ?? [] as $n) {
            if ($n['examTypeId'] === (int)$e['examTypeId'] && $n['note'] === $ergebnisse[$i]['note']
                && ($examId > 0 ? $n['examId'] === $examId : $n['datum'] === $e['datum'])) {
                $da = true;
            }
        }
        $ergebnisse[$i]['status'] = $da ? 'ok' : 'fehler';
        if (!$da) { $ergebnisse[$i]['fehler'] = 'Nach dem Speichern nicht in WebUntis gefunden'; }
    }
    return ['ergebnisse' => $ergebnisse, 'matrix' => ['schueler' => array_values($nachher)]];
}


// ---------- Klassenbuch (seit 2026-12-07) ----------
// Dieselben Aufrufe wie die Klassenbuchseite einer Stunde in WebUntis (classregpage.do und ihre Dialoge), erkundet und
// erprobt auf der Spielwiese am 2026-12-07. Jeder Dialog bringt sein eigenes _csrf mit; es wird je Aufruf frisch geholt.

function zeit_hhmm(int $t): string {
    return sprintf('%02d:%02d', intdiv($t, 100), $t % 100);
}

function csrf_aus(string $html): string {
    if (!preg_match('~name="_csrf" value="([^"]+)"~', $html, $m)) {
        throw new UntisFehler('WebUntis-Formular ohne Sicherheitsschlüssel.');
    }
    return $m[1];
}

function stundenplan(Sitzung $s, string $von, string $bis): array {
    datum_nach($von); datum_nach($bis);
    if ((new DateTime($bis))->diff(new DateTime($von))->days > 14) {
        throw new UntisFehler('Höchstens 14 Tage auf einmal.');
    }
    $app = $s->anfrage('GET', 'api/rest/view/v1/app/data');
    $person = (int)($app['user']['person']['id'] ?? 0);
    if ($person <= 0) {
        throw new UntisFehler('Dieses WebUntis-Konto gehört zu keiner Lehrkraft.');
    }
    $j = $s->anfrage('GET', 'api/rest/view/v1/timetable/entries', ['start' => $von, 'end' => $bis, 'format' => 1,
        'resourceType' => 'TEACHER', 'resources' => $person, 'periodTypes' => '', 'timetableType' => 'MY_TIMETABLE']);
    $name = function (array $e, string $pos): string {
        $teile = [];
        foreach (($e[$pos] ?? null) ?: [] as $x) {
            $teile[] = (string)($x['current']['shortName'] ?? '');
        }
        return implode(', ', array_filter($teile));
    };
    $aus = [];
    foreach (($j['days'] ?? []) as $tag) {
        foreach (($tag['gridEntries'] ?? []) as $e) {
            $aus[] = ['ttid' => (int)($e['ids'][0] ?? 0), 'datum' => substr($e['duration']['start'], 0, 10),
                'beginn' => substr($e['duration']['start'], 11, 5), 'ende' => substr($e['duration']['end'], 11, 5),
                'art' => (string)($e['type'] ?? ''), 'status' => (string)($e['status'] ?? ''),
                'klassen' => $name($e, 'position1'), 'fach' => $name($e, 'position2'), 'raum' => $name($e, 'position3'),
                'info' => (string)($e['lessonInfo'] ?? ''), 'text' => trim((string)($e['substitutionText'] ?? ''))];
        }
    }
    usort($aus, fn($a, $b) => [$a['datum'], $a['beginn']] <=> [$b['datum'], $b['beginn']]);
    return $aus;
}

function viewmodel(string $html): array {
    if (!preg_match('~data-dojo-props="([^"]*viewModel[^"]*)"~', $html, $m)) {
        throw new UntisFehler('Diese Stunde hat kein Klassenbuch (oder keine Berechtigung).');
    }
    $props = html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $i = strpos($props, 'viewModel: ');
    $rest = substr($props, $i + 11);
    // JSON-Objekt bis zur passenden schließenden Klammer
    $tiefe = 0; $inStr = false; $esc = false;
    for ($k = 0, $n = strlen($rest); $k < $n; $k++) {
        $c = $rest[$k];
        if ($inStr) {
            if ($esc) { $esc = false; } elseif ($c === '\\') { $esc = true; } elseif ($c === '"') { $inStr = false; }
            continue;
        }
        if ($c === '"') { $inStr = true; } elseif ($c === '{') { $tiefe++; } elseif ($c === '}') {
            if (--$tiefe === 0) { break; }
        }
    }
    $vm = json_decode(substr($rest, 0, $k + 1), true);
    if (!is_array($vm)) {
        throw new UntisFehler('Klassenbuchseite hat ein unbekanntes Format.');
    }
    return $vm;
}

function eintraege_der_stunde(Sitzung $s, array $periode): array {
    $tag = (int)$periode['date'];
    $t = $s->anfrage('GET', 'classregeventlist.do', [], null, true);
    $bereich = json_encode(['name' => '', 'id' => -1, 'type' => 'CUSTOM', 'startDate' => $tag, 'endDate' => $tag,
                            'restrictToSchoolyear' => true]);
    $t = $s->formular('classregeventlist.do', ['klasseOrStudentgroupId' => '-1', 'studentId' => '-1',
        'eventReasonId' => '-1', 'selectedDateRange' => $bereich, '_csrf' => csrf_aus($t)]);
    $aus = [];
    preg_match_all('~<tr[^>]*>(.*?)</tr>~s', $t, $zeilen);
    foreach ($zeilen[1] as $tr) {
        if (!preg_match('~name="selId" value="(\d+)"~', $tr, $m)) { continue; }
        preg_match_all('~<td[^>]*>(.*?)</td>~s', $tr, $td);
        $z = array_map('text_aus', $td[1]);
        // Spalten: Auswahl, Knöpfe, Symbol, Schüler, Klasse, Tag, Datum, Zeit, Fach, Lehrkraft, Kategorie, ..., Text
        if (count($z) < 10 || $z[7] !== zeit_hhmm((int)$periode['startTime'])) { continue; }
        $aus[] = ['id' => (int)$m[1], 'schueler' => $z[3], 'fach' => $z[8], 'lehrkraft' => $z[9],
                  'text' => end($z)];
    }
    return $aus;
}

function stunde(Sitzung $s, int $ttid): array {
    $html = $s->anfrage('GET', 'classregpage.do', ['ttid' => $ttid, 'isBlockSelected' => 'false'], null, true);
    $vm = viewmodel($html);
    $p = $vm['period'];
    $abw = [];
    foreach (($vm['absenceRows'] ?? []) as $r) {
        $a = $r['absence'];
        $abw[] = ['id' => (int)$a['id'], 'studentId' => (int)$a['person']['id'], 'name' => $a['person']['displayName'],
            'vonDatum' => datum_aus($a['startDate']), 'bisDatum' => datum_aus($a['endDate']),
            'von' => zeit_hhmm((int)$a['startTime']), 'bis' => zeit_hhmm((int)$a['endTime']),
            'grund' => (string)($a['absenceReason']['name'] ?? ''), 'grundId' => (int)($a['absenceReason']['id'] ?? 0), 'text' => (string)($a['text'] ?? ''),
            'entschuldigt' => (bool)($a['excuseStatus']['isExcused'] ?? false),
            'status' => (string)($a['excuseStatus']['name'] ?? ''),
            'nurDieseStunde' => nur_diese_stunde($a, $p)];
    }
    $schueler = array_map(fn($x) => ['id' => (int)$x['id'], 'name' => $x['displayName'],
        'vorname' => $x['foreName'] ?? '', 'nachname' => $x['longName'] ?? '', 'klasse' => $x['klasse']['name'] ?? '',
        'abwesend' => (bool)($x['absent'] ?? false), 'befreit' => (bool)($x['exempted'] ?? false)], $vm['students'] ?? []);
    $lehrstoff = '';
    $lt = $s->anfrage('GET', 'lessontopicdlg.do', ['selId' => $ttid], null, true);
    if (preg_match('~<textarea[^>]*name="topic"[^>]*>(.*?)</textarea>~s', $lt, $m)) {
        $lehrstoff = trim(html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    }
    return [
        'ttid' => $ttid, 'datum' => datum_aus($p['date']),
        'beginn' => zeit_hhmm((int)$p['startTime']), 'ende' => zeit_hhmm((int)$p['endTime']),
        'fach' => (string)($p['lesson']['subjects'] ?? ''), 'klassen' => (string)($p['lesson']['klassen'] ?? ''),
        'lsId' => (int)($p['lesson']['id'] ?? 0),
        'darfAbwesenheit' => (bool)($vm['absenceAllowed'] ?? false),
        'darfEintrag' => (bool)($vm['classregEventAllowed'] ?? false),
        'kontrolliert' => str_contains($html, 'wurden kontrolliert'),
        'kontrolleMoeglich' => str_contains($html, 'absencesCheckedCommandButton'),
        'kontrolleAb' => preg_match('~Abwesenheitskontrolle ab:\s*([0-9.]+\s*-\s*[0-9:]+)~u', text_ohne($html), $m) ? $m[1] : '',
        'schueler' => $schueler, 'abwesenheiten' => $abw, 'lehrstoff' => $lehrstoff,
        'eintraege' => eintraege_der_stunde($s, $p),
    ];
}

function text_ohne(string $html): string {
    return preg_replace('~\s+~u', ' ', html_entity_decode(strip_tags($html), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
}

/** Liegt die Abwesenheit ganz in dieser Stunde? Nur dann darf die Stunde sie ändern oder löschen. */
function nur_diese_stunde(array $a, array $p): bool {
    return (int)$a['startDate'] === (int)$p['date'] && (int)$a['endDate'] === (int)$p['date']
        && (int)$a['startTime'] >= (int)$p['startTime'] && (int)$a['endTime'] <= (int)$p['endTime'];
}

function klassenbuchseite(Sitzung $s, int $ttid): array {
    $html = $s->anfrage('GET', 'classregpage.do', ['ttid' => $ttid, 'isBlockSelected' => 'false'], null, true);
    return [$html, viewmodel($html)];
}

/** Seite der Stunde lesen, Schüler prüfen; liefert [html, viewModel, Abwesenheit des Schülers oder null]. */
function abwesenheit_von(Sitzung $s, int $ttid, int $sid): array {
    [$html, $vm] = klassenbuchseite($s, $ttid);
    if (!in_array($sid, array_map(fn($x) => (int)$x['id'], $vm['students'] ?? []), true)) {
        throw new UntisFehler('Schüler gehört nicht zu dieser Stunde.');
    }
    foreach (($vm['absenceRows'] ?? []) as $r) {
        if ((int)$r['absence']['person']['id'] === $sid) {
            return [$html, $vm, $r['absence']];
        }
    }
    return [$html, $vm, null];
}

/** Abwesenheit für die ganze Stunde anlegen; liefert die neue Abwesenheit aus der Antwort von WebUntis. */
function abwesenheit_anlegen(Sitzung $s, int $ttid, int $sid, string $html, array $vm): array {
    if (empty($vm['absenceAllowed'])) { throw new UntisFehler('Keine Berechtigung für Abwesenheiten in dieser Stunde.'); }
    $j = json_decode($s->formular('classregpage.do', ['ttid' => $ttid, 'isBlockSelected' => 'false',
        'insert' => 'insert', 'selId' => $sid, 'reload' => 0, '_csrf' => csrf_oder_sitzung($s, $html)]), true);
    foreach (($j['args'][0]['absenceRows'] ?? []) as $r) {
        if ((int)$r['absence']['person']['id'] === $sid) { return $r['absence']; }
    }
    throw new UntisFehler('WebUntis hat die Abwesenheit nicht angenommen.');
}

function abwesend(Sitzung $s, int $ttid, int $sid): void {
    [$html, $vm, $a] = abwesenheit_von($s, $ttid, $sid);
    if ($a === null) { abwesenheit_anlegen($s, $ttid, $sid, $html, $vm); return; }
    if (!nur_diese_stunde($a, $vm['period'])) { return; }   // schon länger abwesend (z. B. ganzer Tag)
    // war verspätet → ganze Stunde, Grund zurücksetzen
    abwesenheit_aendern($s, $ttid, $vm['period'], $a, (int)$vm['period']['endTime'], -1);
}

function csrf_oder_sitzung(Sitzung $s, string $html): string {
    return preg_match('~name="_csrf" value="([^"]+)"~', $html, $m) ? $m[1] : $s->csrfSitzung();
}

/** Abwesenheitsdialog: Endzeit/Grund ändern ($loeschen = false) oder löschen. */
function abwesenheit_aendern(Sitzung $s, int $ttid, array $p, array $a, int $ende, int $grund, bool $loeschen = false): void {
    $q = ['selId' => (int)$a['id'], 'abTimetableId' => $ttid, 'abStartTime' => (int)$p['startTime'],
          'abEndTime' => (int)$p['endTime']];
    $dlg = $s->anfrage('GET', 'absencedlg.do', $q, null, true);
    $felder = $q + [($loeschen ? 'delete' : 'change') => ($loeschen ? 'delete' : 'change'),
        'startTime' => 'T' . zeit_hhmm((int)$a['startTime']), 'endTime' => 'T' . zeit_hhmm($ende),
        'absenceReason' => $grund !== 0 ? $grund : ((int)($a['absenceReason']['id'] ?? 0) ?: -1),
        'text' => (string)($a['text'] ?? ''), '_csrf' => csrf_aus($dlg)];
    $j = json_decode($s->formular('absencedlg.do', $felder), true);
    if (empty($j['success'])) { throw new UntisFehler('WebUntis hat die Änderung der Abwesenheit nicht angenommen.'); }
}

function grund_verspaetet(Sitzung $s, int $ttid, array $p, array $a): int {
    $dlg = $s->anfrage('GET', 'absencedlg.do', ['selId' => (int)$a['id'], 'abTimetableId' => $ttid,
        'abStartTime' => (int)$p['startTime'], 'abEndTime' => (int)$p['endTime']], null, true);
    if (preg_match('~<select[^>]*name="absenceReason"[^>]*>(.*?)</select>~s', $dlg, $m)
        && preg_match_all('~<option[^>]*value="(\d+)"[^>]*>\s*([^<]*)~', $m[1], $o, PREG_SET_ORDER)) {
        foreach ($o as $x) {
            if (mb_stripos($x[2], 'verspät') !== false) { return (int)$x[1]; }
        }
    }
    return 0;
}

function minuten_plus(int $hhmm, int $min): int {
    $t = intdiv($hhmm, 100) * 60 + $hhmm % 100 + $min;
    return intdiv($t, 60) * 100 + $t % 60;
}

function verspaetet(Sitzung $s, int $ttid, int $sid, int $minuten): void {
    if ($minuten < 1 || $minuten > 90) { throw new UntisFehler('Verspätung in Minuten (1 bis 90).'); }
    [$html, $vm, $a] = abwesenheit_von($s, $ttid, $sid);
    $p = $vm['period'];
    if ($a !== null && !nur_diese_stunde($a, $p)) {
        throw new UntisFehler('Für diesen Schüler gilt eine längere Abwesenheit. Bitte in WebUntis ändern.');
    }
    $a ??= abwesenheit_anlegen($s, $ttid, $sid, $html, $vm);
    $ende = min(minuten_plus((int)$p['startTime'], $minuten), (int)$p['endTime']);
    abwesenheit_aendern($s, $ttid, $p, $a, $ende, grund_verspaetet($s, $ttid, $p, $a));
}

function anwesend(Sitzung $s, int $ttid, int $sid): void {
    [, $vm, $a] = abwesenheit_von($s, $ttid, $sid);
    if ($a === null) { return; }
    if (!nur_diese_stunde($a, $vm['period'])) {
        throw new UntisFehler('Für diesen Schüler gilt eine längere Abwesenheit (z. B. ganzer Tag). Bitte in WebUntis ändern.');
    }
    abwesenheit_aendern($s, $ttid, $vm['period'], $a, (int)$a['endTime'], 0, true);
}

function kontrolliert(Sitzung $s, int $ttid): void {
    $html = $s->anfrage('GET', 'classregpage.do', ['ttid' => $ttid, 'isBlockSelected' => 'false'], null, true);
    if (!str_contains($html, 'absencesCheckedCommandButton')) {
        if (str_contains($html, 'wurden kontrolliert')) { return; }
        throw new UntisFehler('Die Abwesenheitskontrolle ist für diese Stunde noch nicht möglich.');
    }
    $j = json_decode($s->formular('classregpage.do', ['ttid' => $ttid, 'isBlockSelected' => 'false',
        'absencechecked' => 'absencechecked', 'reload' => 0, '_csrf' => csrf_oder_sitzung($s, $html)]), true);
    if (empty($j['success'])) { throw new UntisFehler('WebUntis hat die Kontrolle nicht angenommen.'); }
}

function lehrstoff(Sitzung $s, int $ttid, string $text): void {
    $dlg = $s->anfrage('GET', 'lessontopicdlg.do', ['selId' => $ttid], null, true);
    $f = [];
    foreach (['lessonNo', 'date', 'startTime', 'endTime', 'lastUpdate', 'teachingMethod', 'remark'] as $n) {
        if (preg_match('~name="' . $n . '"[^>]*value="([^"]*)"~', $dlg, $m)) {
            $f[$n] = html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
    }
    if (preg_match('~<select[^>]*name="teachingMethod"[^>]*>.*?<option[^>]*value="(\d+)"[^>]*selected~s', $dlg, $m)) {
        $f['teachingMethod'] = $m[1];
    }
    $j = json_decode($s->formular('lessontopicdlg.do', ['selId' => $ttid, 'change' => 'change', 'keepOpen' => '',
        'topic' => $text, 'teachingMethod' => $f['teachingMethod'] ?? '0', 'remark' => $f['remark'] ?? '',
        'lessonNo' => $f['lessonNo'] ?? '', 'date' => $f['date'] ?? '', 'startTime' => $f['startTime'] ?? '',
        'endTime' => $f['endTime'] ?? '', 'lastUpdate' => $f['lastUpdate'] ?? '', '_csrf' => csrf_aus($dlg)]), true);
    if (empty($j['success'])) { throw new UntisFehler('WebUntis hat den Lehrstoff nicht angenommen.'); }
}

function eintrag(Sitzung $s, int $ttid, array $sids, string $text): void {
    [, $vm] = klassenbuchseite($s, $ttid);
    if (empty($vm['classregEventAllowed'])) { throw new UntisFehler('Keine Berechtigung für Klassenbucheinträge in dieser Stunde.'); }
    $erlaubt = array_map(fn($x) => (int)$x['id'], $vm['students'] ?? []);
    $sids = array_values(array_unique(array_map('intval', $sids)));
    if (!$sids || array_diff($sids, $erlaubt)) { throw new UntisFehler('Schüler gehört nicht zu dieser Stunde.'); }
    $p = $vm['period'];
    $dlg = $s->anfrage('GET', 'classregeventdlg.do', ['ttid' => $ttid, 'preselectStudentIds' => $sids[0]], null, true);
    $lessonId = preg_match('~name="lessonId" type="hidden" value="(\d+)"~', $dlg, $m) ? $m[1] : (string)$p['lesson']['id'];
    $userId = preg_match('~name="userId" type="hidden" value="(\d+)"~', $dlg, $m) ? $m[1] : '';
    $felder = 'ttid=' . $ttid . '&change=change&date=' . datum_aus($p['date']) . '&time=T' . zeit_hhmm((int)$p['startTime'])
        . '&eventReason=';
    foreach ($sids as $id) { $felder .= '&studentIds=' . $id; }
    $felder .= '&' . http_build_query(['lessonId' => $lessonId, 'timetableId' => $ttid, 'text' => $text,
        'countdown' => 1000, 'userId' => $userId, 'createDate' => 0, 'lastUpdate' => 0, '_csrf' => csrf_aus($dlg)]);
    $j = json_decode($s->formularRoh('classregeventdlg.do', $felder), true);
    if (empty($j['success'])) { throw new UntisFehler('WebUntis hat den Klassenbucheintrag nicht angenommen.'); }
}

function eintrag_loeschen(Sitzung $s, int $ttid, int $id): void {
    $vm = viewmodel($s->anfrage('GET', 'classregpage.do', ['ttid' => $ttid, 'isBlockSelected' => 'false'], null, true));
    if (!in_array($id, array_column(eintraege_der_stunde($s, $vm['period']), 'id'), true)) {
        throw new UntisFehler('Eintrag gehört nicht zu dieser Stunde.');
    }
    $tag = (int)$vm['period']['date'];
    $t = $s->anfrage('GET', 'classregeventlist.do', [], null, true);
    $s->formular('classregeventlist.do', ['delete' => 'delete', 'selId' => $id, 'klasseOrStudentgroupId' => '-1',
        'studentId' => '-1', 'eventReasonId' => '-1', 'selectedDateRange' => json_encode(['name' => '', 'id' => -1,
        'type' => 'CUSTOM', 'startDate' => $tag, 'endDate' => $tag, 'restrictToSchoolyear' => true]),
        '_csrf' => csrf_aus($t)]);
}

function gruende(Sitzung $s): array {
    $t = $s->anfrage('GET', 'absencelist.do', [], null, true);
    $aus = [];
    if (preg_match('~<select[^>]*name="absenceReasonId"[^>]*>(.*?)</select>~s', $t, $m)
        && preg_match_all('~<option[^>]*value="(\d+)"[^>]*>\s*([^<]*)~', $m[1], $o, PREG_SET_ORDER)) {
        foreach ($o as $x) {
            $name = trim(html_entity_decode($x[2], ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            if ((int)$x[1] > 0 && $name !== '') { $aus[] = ['id' => (int)$x[1], 'name' => $name]; }
        }
    }
    return $aus;
}

function grund_setzen(Sitzung $s, int $ttid, int $sid, int $grund): void {
    [, $vm, $a] = abwesenheit_von($s, $ttid, $sid);
    if ($a === null) { throw new UntisFehler('Der Schüler ist in dieser Stunde nicht abwesend.'); }
    if (!nur_diese_stunde($a, $vm['period'])) {
        throw new UntisFehler('Für diesen Schüler gilt eine längere Abwesenheit. Bitte in WebUntis ändern.');
    }
    if ($grund !== -1 && !in_array($grund, array_column(gruende($s), 'id'), true)) {
        throw new UntisFehler('Unbekannter Abwesenheitsgrund.');
    }
    abwesenheit_aendern($s, $ttid, $vm['period'], $a, (int)$a['endTime'], $grund);
}

// ---------- Auftrag ausführen ----------

$aktion = (string)($auftrag['aktion'] ?? '');
$lsId = (int)($auftrag['lsId'] ?? 0);
$ttid = (int)($auftrag['ttid'] ?? 0);
const NOTEN_AKTIONEN = ['pruefen', 'kurse', 'schueler', 'matrix', 'eintragen'];
const KB_AKTIONEN = ['stundenplan', 'stunde', 'abwesend', 'verspaetet', 'anwesend', 'kontrolliert', 'lehrstoff',
                     'eintrag', 'eintrag_loeschen', 'gruende', 'grund'];
$s = null;
try {
    if (!in_array($aktion, [...NOTEN_AKTIONEN, ...KB_AKTIONEN], true)) {
        antwort(['fehler' => 'Unbekannter Auftrag.'], 400);
    }
    if (in_array($aktion, ['schueler', 'matrix', 'eintragen'], true) && $lsId <= 0) {
        antwort(['fehler' => 'Unterricht (lsId) fehlt.'], 400);
    }
    if (in_array($aktion, KB_AKTIONEN, true) && !in_array($aktion, ['stundenplan', 'gruende'], true) && $ttid <= 0) {
        antwort(['fehler' => 'Stunde (ttid) fehlt.'], 400);
    }
    $sid = (int)($auftrag['studentId'] ?? 0);
    if (in_array($aktion, ['abwesend', 'verspaetet', 'anwesend', 'grund'], true) && $sid <= 0) {
        antwort(['fehler' => 'Schüler (studentId) fehlt.'], 400);
    }
    $text = trim((string)($auftrag['text'] ?? ''));
    if (in_array($aktion, ['lehrstoff', 'eintrag'], true) && mb_strlen($text) > 1000) {
        antwort(['fehler' => 'Text zu lang (höchstens 1000 Zeichen).'], 400);
    }
    if ($aktion === 'eintrag' && $text === '') {
        antwort(['fehler' => 'Der Klassenbucheintrag braucht einen Text.'], 400);
    }
    $s = new Sitzung($benutzer, $passwort);
    unset($passwort, $auftrag['passwort']);
    $ergebnis = match ($aktion) {
        'pruefen' => ['ok' => true],
        'kurse' => ['kurse' => kurse($s)],
        'schueler' => ['schueler' => schuelerliste($s, $lsId)],
        'matrix' => matrix($s, $lsId),
        'eintragen' => (function () use ($s, $lsId, $auftrag) {
            $eintraege = $auftrag['eintraege'] ?? null;
            if (!is_array($eintraege) || !$eintraege || count($eintraege) > MAX_EINTRAEGE) {
                throw new UntisFehler('Keine oder zu viele Einträge (höchstens ' . MAX_EINTRAEGE . ').');
            }
            return eintragen($s, $lsId, array_values($eintraege), !empty($auftrag['probe']));
        })(),
        'stundenplan' => ['stunden' => stundenplan($s, (string)($auftrag['von'] ?? ''), (string)($auftrag['bis'] ?? ''))],
        'stunde' => stunde($s, $ttid),
        'gruende' => ['gruende' => gruende($s)],
        default => (function () use ($s, $aktion, $ttid, $sid, $text, $auftrag) {
            match ($aktion) {
                'abwesend' => abwesend($s, $ttid, $sid),
                'verspaetet' => verspaetet($s, $ttid, $sid, (int)($auftrag['minuten'] ?? 0)),
                'anwesend' => anwesend($s, $ttid, $sid),
                'kontrolliert' => kontrolliert($s, $ttid),
                'lehrstoff' => lehrstoff($s, $ttid, $text),
                'eintrag' => eintrag($s, $ttid, (array)($auftrag['studentIds'] ?? []), $text),
                'eintrag_loeschen' => eintrag_loeschen($s, $ttid, (int)($auftrag['eintragId'] ?? 0)),
                'grund' => grund_setzen($s, $ttid, $sid, (int)($auftrag['grundId'] ?? 0)),
            };
            return stunde($s, $ttid);   // Kontrolle: frisch gelesen
        })(),
    };
    $s->abmelden();
    antwort($ergebnis);
} catch (UntisFehler $f) {
    $s?->abmelden();
    antwort(['fehler' => $f->getMessage()], 502);
} catch (Throwable $f) {
    $s?->abmelden();
    antwort(['fehler' => getenv('NB_WU_SERVER') ? 'Interner Fehler: ' . $f->getMessage() . ' @' . $f->getLine()
        : 'Interner Fehler in der Brücke.'], 500);
}
