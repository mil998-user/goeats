-- Factura correcta (22 dic): numero propio de la factura, reintentos con el SRI y vencimiento de la firma.
-- Las facturas anteriores quedan con establecimiento vacio y no chocan con la numeracion unica
ALTER TABLE `Issuer` ADD COLUMN `firmaVence` DATETIME(3) NULL;

ALTER TABLE `Invoice`
  MODIFY `estado` VARCHAR(191) NOT NULL DEFAULT 'PENDIENTE',
  MODIFY `observaciones` TEXT NULL,
  ADD COLUMN `establecimiento` VARCHAR(3) NULL,
  ADD COLUMN `puntoEmision` VARCHAR(3) NULL,
  ADD COLUMN `codigoNumerico` VARCHAR(8) NULL,
  ADD COLUMN `xmlFirmado` LONGTEXT NULL,
  ADD COLUMN `fechaAutorizacion` VARCHAR(191) NULL,
  ADD COLUMN `intentos` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `proximoIntento` DATETIME(3) NULL,
  ADD COLUMN `reservadaHasta` DATETIME(3) NULL;

CREATE UNIQUE INDEX `Invoice_numero_key` ON `Invoice`(`issuerId`, `tipoAmbiente`, `establecimiento`, `puntoEmision`, `secuencial`);
CREATE INDEX `Invoice_proximoIntento_idx` ON `Invoice`(`proximoIntento`);
