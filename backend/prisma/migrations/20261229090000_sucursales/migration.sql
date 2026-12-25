-- Sucursales (25 dic). Solo agrega. Los restaurantes de hoy quedan igual
-- AlterTable
ALTER TABLE `MenuCategory` ADD COLUMN `sourceId` INTEGER NULL;

-- AlterTable
ALTER TABLE `MenuItem` ADD COLUMN `hiddenHere` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `sourceId` INTEGER NULL;

-- AlterTable
ALTER TABLE `MenuItemVariant` ADD COLUMN `ownPrice` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `ownPromo` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `sourceId` INTEGER NULL;

-- AlterTable
ALTER TABLE `Restaurant` ADD COLUMN `parentId` INTEGER NULL,
    ADD COLUMN `reviewNote` VARCHAR(300) NULL;

-- AlterTable
ALTER TABLE `User` MODIFY `role` ENUM('SUPER_ADMIN', 'RESTAURANT_OWNER', 'CAJERO', 'PRODUCCION', 'MOZO', 'CUSTOMER', 'MOTORIZADO', 'ENCARGADO') NOT NULL DEFAULT 'MOZO',
    MODIFY `requestedRole` ENUM('SUPER_ADMIN', 'RESTAURANT_OWNER', 'CAJERO', 'PRODUCCION', 'MOZO', 'CUSTOMER', 'MOTORIZADO', 'ENCARGADO') NULL;

-- CreateIndex
CREATE UNIQUE INDEX `MenuCategory_restaurantId_sourceId_key` ON `MenuCategory`(`restaurantId`, `sourceId`);

-- CreateIndex
CREATE UNIQUE INDEX `MenuItemVariant_menuItemId_sourceId_key` ON `MenuItemVariant`(`menuItemId`, `sourceId`);

-- AddForeignKey
ALTER TABLE `Restaurant` ADD CONSTRAINT `Restaurant_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `Restaurant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MenuCategory` ADD CONSTRAINT `MenuCategory_sourceId_fkey` FOREIGN KEY (`sourceId`) REFERENCES `MenuCategory`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MenuItem` ADD CONSTRAINT `MenuItem_sourceId_fkey` FOREIGN KEY (`sourceId`) REFERENCES `MenuItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MenuItemVariant` ADD CONSTRAINT `MenuItemVariant_sourceId_fkey` FOREIGN KEY (`sourceId`) REFERENCES `MenuItemVariant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

