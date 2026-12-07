-- EqLar · esquema do banco (MariaDB 11 / MySQL 8)
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS settings (
  k VARCHAR(64) PRIMARY KEY,
  v TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  login VARCHAR(40) NOT NULL UNIQUE,
  pass_hash VARCHAR(255) NOT NULL,
  must_change TINYINT(1) NOT NULL DEFAULT 1,
  role ENUM('admin','gestao','colab') NOT NULL DEFAULT 'colab',
  color VARCHAR(9) NOT NULL DEFAULT '#4E5BA6',
  shift_start TIME NULL,
  shift_end TIME NULL,
  cap_minutes SMALLINT NOT NULL DEFAULT 420,
  workdays VARCHAR(20) NOT NULL DEFAULT '1,2,3,4,5',
  active TINYINT(1) NOT NULL DEFAULT 1,
  last_seen DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_attempts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ip VARCHAR(45) NOT NULL,
  login VARCHAR(40) NOT NULL,
  ok TINYINT(1) NOT NULL,
  at DATETIME NOT NULL,
  KEY ip_at (ip, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rooms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  area VARCHAR(40) NOT NULL DEFAULT '1º andar',
  sort SMALLINT NOT NULL DEFAULT 0,
  nfc_code CHAR(10) NOT NULL UNIQUE,
  active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  title VARCHAR(120) NOT NULL,
  minutes SMALLINT NOT NULL DEFAULT 30,
  kind ENUM('regular','periodica','esporadica','parcial') NOT NULL DEFAULT 'regular',
  notes TEXT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  KEY room (room_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS templates (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- quem faz, em que dia da semana, com que frequência
CREATE TABLE IF NOT EXISTS assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  template_id INT NOT NULL,
  task_id INT NOT NULL,
  user_id INT NOT NULL,
  weekday TINYINT NOT NULL,            -- 1 = segunda ... 7 = domingo
  freq ENUM('semanal','quinzenal','mensal') NOT NULL DEFAULT 'semanal',
  parity TINYINT NOT NULL DEFAULT 0,   -- quinzenal: paridade da semana ISO
  nth TINYINT NOT NULL DEFAULT 1,      -- mensal: 1ª..4ª ocorrência do dia no mês
  share_pct TINYINT NOT NULL DEFAULT 100,
  sort SMALLINT NOT NULL DEFAULT 0,
  KEY tpl_day (template_id, weekday),
  KEY task (task_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS assignment_skips (
  assignment_id INT NOT NULL,
  date DATE NOT NULL,
  PRIMARY KEY (assignment_id, date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- tarefas concretas de cada dia
CREATE TABLE IF NOT EXISTS day_tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  date DATE NOT NULL,
  user_id INT NOT NULL,
  task_id INT NULL,
  assignment_id INT NULL,
  room_id INT NULL,
  title VARCHAR(120) NOT NULL,
  minutes SMALLINT NOT NULL DEFAULT 30,
  share_pct TINYINT NOT NULL DEFAULT 100,
  source ENUM('escala','extra','devolvida','realocada') NOT NULL DEFAULT 'escala',
  from_id INT NULL,
  status ENUM('pendente','feita','nao_feita','aprovada','devolvida','realocada') NOT NULL DEFAULT 'pendente',
  reason VARCHAR(40) NULL,
  reason_text VARCHAR(255) NULL,
  reason_file_id INT UNSIGNED NULL,
  done_at DATETIME NULL,
  done_via ENUM('app','nfc') NULL,
  manager_note VARCHAR(500) NULL,
  reviewed_by INT NULL,
  reviewed_at DATETIME NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY one_per_assignment (date, assignment_id),
  KEY day_user (date, user_id),
  KEY status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS day_generated (
  date DATE PRIMARY KEY,
  at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,                    -- NULL = para todas
  date DATE NOT NULL,
  body VARCHAR(500) NOT NULL,
  author_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY date (date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS room_visits (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  user_id INT NOT NULL,
  at DATETIME NOT NULL,
  KEY room_at (room_id, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS punches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  kind ENUM('entrada','saida') NOT NULL,
  at DATETIME NOT NULL,
  lat DECIMAL(10,7) NULL,
  lng DECIMAL(10,7) NULL,
  accuracy SMALLINT NULL,
  distance_m SMALLINT NULL,
  source ENUM('app','offline','manual') NOT NULL DEFAULT 'app',
  reason VARCHAR(255) NULL,
  created_by INT NULL,
  voided TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY user_at (user_id, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS punch_accepts (
  user_id INT NOT NULL,
  month CHAR(7) NOT NULL,
  accepted_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS files (
  id INT AUTO_INCREMENT PRIMARY KEY,
  token CHAR(32) NOT NULL UNIQUE,
  path VARCHAR(120) NOT NULL,
  mime VARCHAR(60) NOT NULL,
  size INT NOT NULL,
  owner_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  thread VARCHAR(20) NOT NULL,         -- 'grupo' ou 'dm:3-7'
  sender_id INT NOT NULL,
  kind ENUM('texto','audio','foto','tarefa') NOT NULL DEFAULT 'texto',
  body VARCHAR(2000) NULL,
  file_id INT NULL,
  day_task_id INT NULL,
  created_at DATETIME NOT NULL,
  KEY thread_id (thread, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS message_reads (
  user_id INT NOT NULL,
  thread VARCHAR(20) NOT NULL,
  last_id INT NOT NULL,
  PRIMARY KEY (user_id, thread)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS manual_versions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  version INT NOT NULL,
  sections MEDIUMTEXT NOT NULL,        -- JSON [{title, body}]
  published_at DATETIME NOT NULL,
  author_id INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS manual_accepts (
  user_id INT NOT NULL,
  version_id INT NOT NULL,
  accepted_at DATETIME NOT NULL,
  ip VARCHAR(45) NULL,
  PRIMARY KEY (user_id, version_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS change_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  entity ENUM('room','task','assignment') NOT NULL,
  entity_id INT NOT NULL,
  action ENUM('criar','editar','remover') NOT NULL,
  summary VARCHAR(255) NOT NULL,
  before_json TEXT NULL,
  after_json TEXT NULL,
  undone TINYINT(1) NOT NULL DEFAULT 0,
  at DATETIME NOT NULL,
  KEY at (at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS devices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  label VARCHAR(80) NULL,
  created_at DATETIME NOT NULL,
  last_used DATETIME NULL,
  KEY (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
