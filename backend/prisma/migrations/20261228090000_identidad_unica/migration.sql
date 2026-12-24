-- Una cuenta por persona, con cédula o pasaporte (24 dic). Solo agrega. No cambia ni borra cuentas
-- AlterTable
ALTER TABLE `User` ADD COLUMN `passport` VARCHAR(20) NULL,
    ADD COLUMN `billingRuc` VARCHAR(13) NULL,
    ADD COLUMN `identityDueAt` DATETIME(3) NULL,
    ADD COLUMN `identityIssue` VARCHAR(20) NULL,
    ADD COLUMN `requestedRole` ENUM('SUPER_ADMIN', 'RESTAURANT_OWNER', 'CAJERO', 'PRODUCCION', 'MOZO', 'CUSTOMER', 'MOTORIZADO') NULL,
    ADD COLUMN `requestNote` VARCHAR(300) NULL;

-- AlterTable
ALTER TABLE `Restaurant` ADD COLUMN `applicantId` INTEGER NULL;

-- CreateTable
CREATE TABLE `IdentityChange` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `byUserId` INTEGER NOT NULL,
    `before` VARCHAR(20) NULL,
    `after` VARCHAR(20) NULL,
    `reason` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `IdentityChange_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `User_passport_key` ON `User`(`passport`);

-- CreateIndex
CREATE UNIQUE INDEX `Restaurant_applicantId_key` ON `Restaurant`(`applicantId`);

-- AddForeignKey
ALTER TABLE `Restaurant` ADD CONSTRAINT `Restaurant_applicantId_fkey` FOREIGN KEY (`applicantId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
