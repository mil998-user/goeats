-- CreateTable
CREATE TABLE `ClosedAccountEntry` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kind` VARCHAR(20) NOT NULL,
    `type` VARCHAR(40) NOT NULL,
    `detail` VARCHAR(191) NOT NULL,
    `amount` DOUBLE NOT NULL,
    `status` VARCHAR(20) NULL,
    `payphoneId` VARCHAR(191) NULL,
    `orderId` INTEGER NULL,
    `movedAt` DATETIME(3) NOT NULL,
    `closedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ClosedAccountEntry_movedAt_idx`(`movedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
