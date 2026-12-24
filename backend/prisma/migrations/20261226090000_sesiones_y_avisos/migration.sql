-- Sesiones por aparato y fila de avisos al teléfono (24 dic). Solo agrega
-- CreateTable
CREATE TABLE `Device` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `app` VARCHAR(20) NOT NULL,
    `platform` VARCHAR(20) NOT NULL,
    `label` VARCHAR(80) NOT NULL,
    `refreshHash` VARCHAR(64) NULL,
    `previousHash` VARCHAR(64) NULL,
    `rotatedAt` DATETIME(3) NULL,
    `keyUsed` BOOLEAN NOT NULL DEFAULT true,
    `passwordStamp` VARCHAR(16) NOT NULL,
    `pushToken` VARCHAR(512) NULL,
    `pushTokenAt` DATETIME(3) NULL,
    `lastSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Device_pushToken_key`(`pushToken`),
    INDEX `Device_userId_revokedAt_idx`(`userId`, `revokedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PushMessage` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `deviceId` INTEGER NOT NULL,
    `kind` VARCHAR(40) NOT NULL,
    `title` VARCHAR(80) NOT NULL,
    `body` VARCHAR(200) NOT NULL,
    `url` VARCHAR(200) NOT NULL,
    `dedupeKey` VARCHAR(120) NOT NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `sendAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NOT NULL,
    `sentAt` DATETIME(3) NULL,
    `openedAt` DATETIME(3) NULL,
    `lastError` VARCHAR(200) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `PushMessage_dedupeKey_key`(`dedupeKey`),
    INDEX `PushMessage_status_sendAt_idx`(`status`, `sendAt`),
    INDEX `PushMessage_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OrderPushState` (
    `orderId` INTEGER NOT NULL,
    `state` VARCHAR(60) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `OrderPushState_updatedAt_idx`(`updatedAt`),
    PRIMARY KEY (`orderId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Order_updatedAt_idx` ON `Order`(`updatedAt`);

-- AddForeignKey
ALTER TABLE `Device` ADD CONSTRAINT `Device_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PushMessage` ADD CONSTRAINT `PushMessage_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `Device`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

