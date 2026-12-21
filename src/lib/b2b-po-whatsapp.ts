import { prisma } from '@/lib/prisma';
import { sendMetaWhatsAppTemplate } from '@/lib/whatsapp';
import { formatPOItemsForTemplate } from '@/lib/whatsapp-po';

/**
 * Send a Purchase Order to the vendor via Meta WhatsApp Cloud API (`hotel_purchase_order` template).
 * Respects the `purchaseOrderVendor` trigger toggle in /hotel/messages and org message quota.
 */
export async function dispatchPurchaseOrderWhatsApp(orderId: string) {
  const order = await prisma.b2BOrder.findUnique({
    where: { id: orderId },
    include: {
      property: {
        select: {
          id: true,
          name: true,
          address: true,
          city: true,
          state: true,
        },
      },
      supplier: {
        select: {
          id: true,
          name: true,
          phone: true,
        },
      },
      items: {
        include: {
          product: {
            select: {
              name: true,
              unit: true,
            },
          },
        },
      },
    },
  });

  if (!order) {
    return { success: false, error: 'Purchase order not found' };
  }

  const vendorPhone = order.supplier?.phone?.trim();
  if (!vendorPhone) {
    return { success: false, error: 'Vendor phone number is missing' };
  }

  const hotelName = (order.property?.name || 'Hotel').replace(/[\r\n\t]+/g, ' ').trim();
  const hotelAddress = [order.property?.address, order.property?.city, order.property?.state]
    .filter(Boolean)
    .join(', ')
    .replace(/[\r\n\t]+/g, ' ')
    .trim() || 'Hotel Premises';

  const poNumber = order.orderNo;
  const vendorName = (order.supplier?.name || 'Vendor').replace(/[\r\n\t]+/g, ' ').trim();
  const itemsText = formatPOItemsForTemplate(
    order.items.map((item) => ({
      name: item.product?.name || 'Item',
      quantity: item.quantity,
      unit: item.product?.unit || 'units',
    }))
  );
  const expectedDate = order.deliveryDate
    ? new Date(order.deliveryDate).toISOString().split('T')[0]
    : 'As soon as possible';

  const templateParams = [
    hotelName,
    hotelAddress,
    poNumber,
    vendorName,
    itemsText,
    expectedDate,
  ];

  let result = await sendMetaWhatsAppTemplate({
    mobile: vendorPhone,
    templateName: 'hotel_purchase_order',
    languageCode: 'en',
    parameters: templateParams,
    buttonUrlParameter: order.id,
    propertyId: order.propertyId ?? undefined,
    trigger: 'purchaseOrderVendor',
  });

  // Retry with en_US if Meta template was registered under English (US)
  if (
    !result.success &&
    !result.disabledByHotel &&
    !result.quotaExhausted &&
    typeof result.error === 'string' &&
    result.error.toLowerCase().includes('translation')
  ) {
    result = await sendMetaWhatsAppTemplate({
      mobile: vendorPhone,
      templateName: 'hotel_purchase_order',
      languageCode: 'en_US',
      parameters: templateParams,
      buttonUrlParameter: order.id,
      propertyId: order.propertyId ?? undefined,
      trigger: 'purchaseOrderVendor',
    });
  }

  return result;
}
