<?php
// Journal des e-mails envoyés par le site, pour l'administrateur : les 500 derniers, et ceux qui attendent
// encore dans la file d'attente. Paramètre facultatif eventId : ne garde que ceux d'un album.
declare(strict_types=1);
require __DIR__ . '/lib.php';
require_post();
require_admin();

$eventId = (int) ($_POST['eventId'] ?? 0);
$iso = static fn (mixed $value): ?string => ($date = stored_date($value)) ? $date->format(DATE_ATOM) : null;

$mails = [];
$queue = [];
try {
    $filter = $eventId > 0 ? 'WHERE l.event_id = ?' : '';
    $stmt = db()->prepare(
        "SELECT l.id, l.event_id, l.kind, l.recipients, l.subject, l.ok, l.created_at, e.title
         FROM mail_log l LEFT JOIN events e ON e.id = l.event_id
         $filter ORDER BY l.created_at DESC, l.id DESC LIMIT 500"
    );
    $stmt->execute($eventId > 0 ? [$eventId] : []);
    foreach ($stmt->fetchAll() as $row) {
        $mails[] = [
            'id' => (int) $row['id'],
            'at' => $iso($row['created_at']),
            'kind' => (string) $row['kind'],
            'recipients' => (string) $row['recipients'],
            'subject' => (string) $row['subject'],
            'ok' => (int) $row['ok'] === 1,
            'eventId' => $row['event_id'] === null ? null : (int) $row['event_id'],
            'eventTitle' => $row['title'] === null ? null : (string) $row['title'],
        ];
    }

    $filter = $eventId > 0 ? 'AND q.event_id = ?' : '';
    $stmt = db()->prepare(
        "SELECT q.kind, q.event_id, q.attempts, q.last_attempt_at, q.abandoned_at, q.created_at, e.title
         FROM mail_queue q LEFT JOIN events e ON e.id = q.event_id
         WHERE q.sent_at IS NULL $filter ORDER BY q.id DESC LIMIT 500"
    );
    $stmt->execute($eventId > 0 ? [$eventId] : []);
    foreach ($stmt->fetchAll() as $row) {
        $queue[] = [
            'kind' => (string) $row['kind'],
            'eventId' => (int) $row['event_id'],
            'eventTitle' => $row['title'] === null ? null : (string) $row['title'],
            'attempts' => (int) $row['attempts'],
            'lastAttemptAt' => $iso($row['last_attempt_at']),
            'abandonedAt' => $iso($row['abandoned_at']),
            'createdAt' => $iso($row['created_at']),
        ];
    }
} catch (Throwable $e) {
    // Table absente (migration pas encore passée) ou base occupée : listes vides plutôt qu'une erreur.
    error_log('OuiSnap : journal des e-mails illisible : ' . $e->getMessage());
}

reply(200, ['ok' => true, 'mails' => $mails, 'queue' => $queue]);
