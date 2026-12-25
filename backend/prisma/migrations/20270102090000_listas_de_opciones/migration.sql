-- Listas de opciones del restaurante (variedades, bebidas) y lo agotado en cada local. Solo agrega tablas
CREATE TABLE `ChoiceList` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(40) NOT NULL,
    `restaurantId` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ListChoice` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `listId` INTEGER NOT NULL,
    `name` VARCHAR(40) NOT NULL,
    `description` VARCHAR(200) NULL,
    `image` LONGTEXT NULL,
    `kind` VARCHAR(30) NULL,
    `isSpicy` BOOLEAN NOT NULL DEFAULT false,
    `price` DOUBLE NOT NULL DEFAULT 0,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ChoiceSoldOut` (
    `choiceId` INTEGER NOT NULL,
    `restaurantId` INTEGER NOT NULL,

    PRIMARY KEY (`choiceId`, `restaurantId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ChoiceList` ADD CONSTRAINT `ChoiceList_restaurantId_fkey` FOREIGN KEY (`restaurantId`) REFERENCES `Restaurant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ListChoice` ADD CONSTRAINT `ListChoice_listId_fkey` FOREIGN KEY (`listId`) REFERENCES `ChoiceList`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ChoiceSoldOut` ADD CONSTRAINT `ChoiceSoldOut_choiceId_fkey` FOREIGN KEY (`choiceId`) REFERENCES `ListChoice`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ChoiceSoldOut` ADD CONSTRAINT `ChoiceSoldOut_restaurantId_fkey` FOREIGN KEY (`restaurantId`) REFERENCES `Restaurant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
