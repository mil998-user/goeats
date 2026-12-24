-- Suscripción de los restaurantes (24 dic). Solo agrega. Los locales actuales quedan gratis y sin fecha de fin
-- AlterTable
ALTER TABLE `Restaurant` ADD COLUMN `planStartedAt` DATETIME(3) NULL,
    ADD COLUMN `planFreeUntil` DATETIME(3) NULL,
    ADD COLUMN `planPaidUntil` DATETIME(3) NULL,
    ADD COLUMN `planCreditDays` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `planPausedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `SaaSOrder` ADD COLUMN `restaurantId` INTEGER NULL,
    ADD COLUMN `coversFrom` DATETIME(3) NULL,
    ADD COLUMN `coversUntil` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `PaymentIntent` ADD COLUMN `restaurantId` INTEGER NULL;

-- AlterTable
ALTER TABLE `PlatformSetting` ADD COLUMN `restaurantMonthlyPrice` DOUBLE NOT NULL DEFAULT 10,
    ADD COLUMN `restaurantAnnualPrice` DOUBLE NOT NULL DEFAULT 100,
    ADD COLUMN `restaurantPromoPercent` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `restaurantPromoEndsAt` DATETIME(3) NULL,
    ADD COLUMN `restaurantFreeMode` VARCHAR(10) NOT NULL DEFAULT 'OPEN',
    ADD COLUMN `restaurantFreeUntil` DATETIME(3) NULL,
    ADD COLUMN `restaurantFreeMonths` INTEGER NOT NULL DEFAULT 3,
    ADD COLUMN `restaurantFreeSince` DATETIME(3) NULL,
    ADD COLUMN `restaurantGraceDays` INTEGER NOT NULL DEFAULT 5;

-- CreateIndex
CREATE INDEX `SaaSOrder_restaurantId_status_idx` ON `SaaSOrder`(`restaurantId`, `status`);
