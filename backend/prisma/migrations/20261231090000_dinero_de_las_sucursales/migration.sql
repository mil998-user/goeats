-- Sucursales: un solo pago, su establecimiento para facturar y cerrarlas. Solo agrega columnas
ALTER TABLE `Restaurant` ADD COLUMN `planBranches` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `closedByOwner` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `invoiceEstab` VARCHAR(3) NULL,
    ADD COLUMN `invoicePoint` VARCHAR(3) NULL,
    ADD COLUMN `invoiceStart` VARCHAR(9) NULL,
    ADD COLUMN `invoiceAddress` VARCHAR(190) NULL;

ALTER TABLE `Invoice` ADD COLUMN `direccionEstab` VARCHAR(190) NULL;

ALTER TABLE `SaaSOrder` ADD COLUMN `branches` INTEGER NULL;

ALTER TABLE `PaymentIntent` ADD COLUMN `branches` INTEGER NULL;

ALTER TABLE `PlatformSetting` ADD COLUMN `restaurantBranchMonthlyPrice` DOUBLE NOT NULL DEFAULT 5,
    ADD COLUMN `restaurantBranchAnnualPrice` DOUBLE NOT NULL DEFAULT 50;
