-- Add BALANCE payment method so players can buy in using their saved leftover balance
ALTER TYPE "ChipPaymentMethod" ADD VALUE IF NOT EXISTS 'BALANCE';

-- Add BUYIN_DEBIT transaction type for immutable balance deductions on verified buy-ins
ALTER TYPE "PlayerBalanceTxType" ADD VALUE IF NOT EXISTS 'BUYIN_DEBIT';
