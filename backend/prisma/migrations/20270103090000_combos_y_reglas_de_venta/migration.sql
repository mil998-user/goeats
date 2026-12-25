-- AlterTable
ALTER TABLE `MenuItem` ADD COLUMN `adultsOnly` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `saleRules` TEXT NULL;

-- AlterTable
ALTER TABLE `ListChoice` ADD COLUMN `adultsOnly` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `Order` ADD COLUMN `needsId` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `Restaurant` ADD COLUMN `menuNotice` VARCHAR(300) NULL;
