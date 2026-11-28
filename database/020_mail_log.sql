-- Journal des e-mails envoyés par le site, consultable dans l'administration.
-- Les lignes liées à un événement partent avec lui (cascade) ; les autres (contact, mot de passe oublié)
-- sont supprimées par la tâche planifiée au bout de six mois.
CREATE TABLE IF NOT EXISTS mail_log (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id INT UNSIGNED NULL,                     -- NULL pour les messages sans album
  kind VARCHAR(32) NOT NULL,                      -- welcome, open_organizer, contact, admin_reset…
  recipients VARCHAR(1000) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  ok TINYINT(1) NOT NULL,                         -- 1 : remis à l'hébergeur de messagerie, 0 : échec
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY mail_log_time (created_at),
  KEY mail_log_event (event_id),
  CONSTRAINT mail_log_event_fk FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
