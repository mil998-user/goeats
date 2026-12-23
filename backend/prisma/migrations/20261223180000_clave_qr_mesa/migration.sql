-- Clave secreta del QR de cada mesa (23 dic): sin ella no se pide ni se llama al mesero desde el celular.
-- Va en su propia tabla para que nunca salga junto con un pedido. Se crea sola al abrir los codigos QR
CREATE TABLE `TableQrKey` (
    `tableId` INTEGER NOT NULL,
    `key` VARCHAR(32) NOT NULL,

    PRIMARY KEY (`tableId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `TableQrKey` ADD CONSTRAINT `TableQrKey_tableId_fkey` FOREIGN KEY (`tableId`) REFERENCES `Table`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
