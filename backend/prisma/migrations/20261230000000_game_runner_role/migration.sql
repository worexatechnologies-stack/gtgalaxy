-- Add dedicated GAME_RUNNER (GR / Floor Runner) staff role for table & chip movement coordination (/gr).
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'GAME_RUNNER';
