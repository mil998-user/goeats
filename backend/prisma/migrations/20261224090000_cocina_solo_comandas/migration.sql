-- Cocina solo con comandas impresas (24 dic). Todo es nuevo: los locales siguen con pantalla
-- AlterTable
ALTER TABLE `Order` ADD COLUMN `kitchenToldJson` LONGTEXT NULL;

-- AlterTable
ALTER TABLE `Printer` ADD COLUMN `lastSeenAt` DATETIME(3) NULL,
    ADD COLUMN `paperWidth` INTEGER NOT NULL DEFAULT 80,
    ADD COLUMN `stationId` VARCHAR(64) NULL;

-- AlterTable
ALTER TABLE `Restaurant` ADD COLUMN `kitchenMode` ENUM('SCREEN', 'TICKETS') NOT NULL DEFAULT 'SCREEN',
    ADD COLUMN `readyReminderMin` INTEGER NOT NULL DEFAULT 20;

-- CreateTable
CREATE TABLE `KitchenTicket` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kind` ENUM('NEW', 'ADDED', 'VOID', 'CHANGE', 'MOVE', 'TEST') NOT NULL,
    `dataJson` LONGTEXT NOT NULL,
    `orderId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PrintJob` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ticketId` INTEGER NOT NULL,
    `printerId` INTEGER NOT NULL,
    `status` ENUM('WAITING', 'SENT', 'PRINTED', 'DISCARDED') NOT NULL DEFAULT 'WAITING',
    `isCopy` BOOLEAN NOT NULL DEFAULT false,
    `maybeCopy` BOOLEAN NOT NULL DEFAULT false,
    `sentAt` DATETIME(3) NULL,
    `doneAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PrintJob_printerId_status_createdAt_idx`(`printerId`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `KitchenTicket` ADD CONSTRAINT `KitchenTicket_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PrintJob` ADD CONSTRAINT `PrintJob_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `KitchenTicket`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PrintJob` ADD CONSTRAINT `PrintJob_printerId_fkey` FOREIGN KEY (`printerId`) REFERENCES `Printer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

