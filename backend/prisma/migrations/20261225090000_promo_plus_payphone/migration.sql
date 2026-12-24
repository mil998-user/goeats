-- Precio Plus en las promociones, mínimo de platos en promoción y cobros con PayPhone (24 dic). Solo agrega
-- AlterTable
ALTER TABLE `MenuItemVariant` ADD COLUMN `plusPromoPrice` DOUBLE NULL;

-- AlterTable
ALTER TABLE `Restaurant` ADD COLUMN `needsFirstPromo` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `PaymentIntent` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `clientTransactionId` VARCHAR(50) NOT NULL,
    `userId` INTEGER NOT NULL,
    `type` VARCHAR(30) NOT NULL,
    `planName` VARCHAR(191) NOT NULL,
    `amountCents` INTEGER NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `payphoneId` VARCHAR(40) NULL,
    `payUrl` TEXT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `checkedAt` DATETIME(3) NULL,
    `saasOrderId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PaymentIntent_clientTransactionId_key`(`clientTransactionId`),
    UNIQUE INDEX `PaymentIntent_payphoneId_key`(`payphoneId`),
    INDEX `PaymentIntent_userId_status_idx`(`userId`, `status`),
    INDEX `PaymentIntent_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PlatformSetting` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `minPromoDishes` INTEGER NOT NULL DEFAULT 1,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `PaymentIntent` ADD CONSTRAINT `PaymentIntent_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

