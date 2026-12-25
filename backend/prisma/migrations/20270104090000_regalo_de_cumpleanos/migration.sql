-- Regalo de cumpleaños: fecha del cliente (opcional), condiciones del local y la línea regalada del pedido
ALTER TABLE `User` ADD COLUMN `birthDate` DATE NULL;
ALTER TABLE `Restaurant` ADD COLUMN `birthdayGift` TEXT NULL;
ALTER TABLE `OrderItem` ADD COLUMN `giftFor` INTEGER NULL;
CREATE INDEX `OrderItem_giftFor_idx` ON `OrderItem`(`giftFor`);
