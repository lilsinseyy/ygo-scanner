package io.github.lilsinseyy.ygoscanner;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.barcode.BarcodeScanner;
import com.google.mlkit.vision.barcode.BarcodeScannerOptions;
import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

/**
 * Texterkennung mit Google ML Kit – läuft komplett auf dem Handy (offline).
 * Aufruf aus JS: CardOcr.recognize({ image: "<Base64-JPEG ohne Präfix>" })
 * Ergebnis: { text, width, height, lines: [{ text, x, y, w, h }] }
 */
@CapacitorPlugin(name = "CardOcr")
public class CardOcrPlugin extends Plugin {

    private TextRecognizer recognizer;

    @Override
    public void load() {
        recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
    }

    @PluginMethod
    public void recognize(PluginCall call) {
        String data = call.getString("image");
        if (data == null || data.isEmpty()) {
            call.reject("Kein Bild übergeben");
            return;
        }

        final Bitmap bitmap;
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (IllegalArgumentException e) {
            call.reject("Bild konnte nicht gelesen werden");
            return;
        }
        if (bitmap == null) {
            call.reject("Bild konnte nicht gelesen werden");
            return;
        }

        InputImage image = InputImage.fromBitmap(bitmap, 0);
        recognizer.process(image)
            .addOnSuccessListener(result -> {
                JSObject out = new JSObject();
                out.put("text", result.getText());
                out.put("width", bitmap.getWidth());
                out.put("height", bitmap.getHeight());
                JSArray lines = new JSArray();
                for (Text.TextBlock block : result.getTextBlocks()) {
                    for (Text.Line line : block.getLines()) {
                        JSObject item = new JSObject();
                        item.put("text", line.getText());
                        Rect box = line.getBoundingBox();
                        if (box != null) {
                            item.put("x", box.left);
                            item.put("y", box.top);
                            item.put("w", box.width());
                            item.put("h", box.height());
                        }
                        lines.put(item);
                    }
                }
                out.put("lines", lines);
                call.resolve(out);
            })
            .addOnFailureListener(e -> call.reject("Texterkennung fehlgeschlagen: " + e.getMessage()));
    }

    /** QR-Codes in einem Foto lesen. Aufruf: CardOcr.scanQr({ image }) → { codes: ["…"] } */
    @PluginMethod
    public void scanQr(PluginCall call) {
        String data = call.getString("image");
        if (data == null || data.isEmpty()) {
            call.reject("Kein Bild übergeben");
            return;
        }
        final Bitmap bitmap;
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (IllegalArgumentException e) {
            call.reject("Bild konnte nicht gelesen werden");
            return;
        }
        if (bitmap == null) {
            call.reject("Bild konnte nicht gelesen werden");
            return;
        }
        BarcodeScanner scanner = BarcodeScanning.getClient(
            new BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build());
        scanner.process(InputImage.fromBitmap(bitmap, 0))
            .addOnSuccessListener(codes -> {
                JSArray list = new JSArray();
                for (Barcode code : codes) {
                    if (code.getRawValue() != null) list.put(code.getRawValue());
                }
                JSObject out = new JSObject();
                out.put("codes", list);
                call.resolve(out);
            })
            .addOnFailureListener(e -> call.reject("QR-Code nicht lesbar: " + e.getMessage()));
    }
}
