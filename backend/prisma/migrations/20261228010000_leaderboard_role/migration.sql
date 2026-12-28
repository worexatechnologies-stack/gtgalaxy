-- Add dedicated read-only LEADERBOARD staff role for weekly rankings access (/leaderboard).
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'LEADERBOARD';
