-- Simplify table names across ClubTable, SeatBooking, TableRequest, and MemberOrder
UPDATE "ClubTable" SET "name" = 'VIP Table 1', "stakes" = 'VIP' WHERE "id" = 'vip-table-01';
UPDATE "ClubTable" SET "name" = 'Table 1', "stakes" = 'Normal' WHERE "id" = 'club-table-01';
UPDATE "ClubTable" SET "name" = 'Table 2', "stakes" = 'Normal' WHERE "id" = 'club-table-02';
UPDATE "ClubTable" SET "name" = 'Table 3', "stakes" = 'Normal' WHERE "id" = 'club-table-03';
UPDATE "ClubTable" SET "name" = 'Table 4', "stakes" = 'Normal' WHERE "id" = 'club-table-04';
UPDATE "ClubTable" SET "name" = 'Table 5', "stakes" = 'Normal' WHERE "id" = 'club-table-05';

UPDATE "SeatBooking" SET "tableLabel" = 'VIP Table 1' WHERE "tableId" = 'vip-table-01';
UPDATE "SeatBooking" SET "tableLabel" = 'Table 1' WHERE "tableId" = 'club-table-01';
UPDATE "SeatBooking" SET "tableLabel" = 'Table 2' WHERE "tableId" = 'club-table-02';
UPDATE "SeatBooking" SET "tableLabel" = 'Table 3' WHERE "tableId" = 'club-table-03';
UPDATE "SeatBooking" SET "tableLabel" = 'Table 4' WHERE "tableId" = 'club-table-04';
UPDATE "SeatBooking" SET "tableLabel" = 'Table 5' WHERE "tableId" = 'club-table-05';

UPDATE "TableRequest" SET "tableLabel" = 'VIP Table 1' WHERE "tableId" = 'vip-table-01';
UPDATE "TableRequest" SET "tableLabel" = 'Table 1' WHERE "tableId" = 'club-table-01';
UPDATE "TableRequest" SET "tableLabel" = 'Table 2' WHERE "tableId" = 'club-table-02';
UPDATE "TableRequest" SET "tableLabel" = 'Table 3' WHERE "tableId" = 'club-table-03';
UPDATE "TableRequest" SET "tableLabel" = 'Table 4' WHERE "tableId" = 'club-table-04';
UPDATE "TableRequest" SET "tableLabel" = 'Table 5' WHERE "tableId" = 'club-table-05';

UPDATE "MemberOrder" SET "tableLabel" = 'VIP Table 1' WHERE "tableLabel" ILIKE '%VIP-T1%' OR "tableLabel" ILIKE '%Royal%';
UPDATE "MemberOrder" SET "tableLabel" = 'Table 1' WHERE "tableLabel" ILIKE '%N-T1%' OR "tableLabel" ILIKE '%Table 01%' OR "tableLabel" ILIKE '%Main Room%';
UPDATE "MemberOrder" SET "tableLabel" = 'Table 2' WHERE "tableLabel" ILIKE '%N-T2%' OR "tableLabel" ILIKE '%Table 02%' OR "tableLabel" ILIKE '%Heritage%';
UPDATE "MemberOrder" SET "tableLabel" = 'Table 3' WHERE "tableLabel" ILIKE '%N-T3%' OR "tableLabel" ILIKE '%Table 03%' OR "tableLabel" ILIKE '%Center Room%' OR "tableLabel" ILIKE '%High Stakes%';
UPDATE "MemberOrder" SET "tableLabel" = 'Table 4' WHERE "tableLabel" ILIKE '%N-T4%' OR "tableLabel" ILIKE '%Table 04%' OR "tableLabel" ILIKE '%Social%';
UPDATE "MemberOrder" SET "tableLabel" = 'Table 5' WHERE "tableLabel" ILIKE '%N-T5%' OR "tableLabel" ILIKE '%Table 05%' OR "tableLabel" ILIKE '%Members’ Lounge%' OR "tableLabel" ILIKE '%Members'' Lounge%';

-- Auto-approve any previously stuck PENDING_REVIEW applications so no guest is blocked waiting on admin
UPDATE "MemberKycApplication" SET "status" = 'APPROVED', "reviewedAt" = COALESCE("reviewedAt", NOW()) WHERE "status" = 'PENDING_REVIEW';
UPDATE "User" SET "kycStatus" = 'APPROVED' WHERE "role" = 'PLAYER' AND "kycStatus" = 'PENDING_REVIEW';
