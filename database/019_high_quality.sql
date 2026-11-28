-- Photos en haute qualité : choisi par l'administrateur pour chaque événement (non coché = qualité standard).
ALTER TABLE events
  ADD COLUMN high_quality TINYINT(1) NOT NULL DEFAULT 0 AFTER max_photos_per_guest;
