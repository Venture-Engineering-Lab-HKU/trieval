#import <AppKit/AppKit.h>
#import <Foundation/Foundation.h>
#import <Vision/Vision.h>

static NSDictionary *Box(CGRect value) {
    return @{ @"x": @(value.origin.x), @"y": @(value.origin.y), @"width": @(value.size.width), @"height": @(value.size.height) };
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc != 2) {
            fprintf(stderr, "Usage: vision-layout <image>\n");
            return 2;
        }
        NSString *imagePath = [NSString stringWithUTF8String:argv[1]];
        NSImage *image = [[NSImage alloc] initWithContentsOfFile:imagePath];
        CGImageRef cgImage = [image CGImageForProposedRect:NULL context:nil hints:nil];
        if (!cgImage) {
            fprintf(stderr, "Unable to load image\n");
            return 2;
        }

        VNRecognizeTextRequest *textRequest = [[VNRecognizeTextRequest alloc] init];
        textRequest.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
        textRequest.usesLanguageCorrection = YES;
        NSError *languageError = nil;
        NSArray<NSString *> *supported = [textRequest supportedRecognitionLanguagesAndReturnError:&languageError];
        NSMutableArray<NSString *> *requestedLanguages = [NSMutableArray array];
        for (NSString *language in @[ @"en-US", @"th-TH" ]) {
            if ([supported containsObject:language]) [requestedLanguages addObject:language];
        }
        if (requestedLanguages.count) textRequest.recognitionLanguages = requestedLanguages;
        textRequest.minimumTextHeight = 0.006;
        VNDetectFaceRectanglesRequest *faceRequest = [[VNDetectFaceRectanglesRequest alloc] init];
        VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithCGImage:cgImage options:@{}];
        NSError *error = nil;
        if (![handler performRequests:@[ textRequest, faceRequest ] error:&error]) {
            NSString *message = error ? error.localizedDescription : @"Vision request failed without an NSError";
            fprintf(stderr, "%s\n", message.UTF8String);
            return 1;
        }

        NSMutableArray *texts = [NSMutableArray array];
        for (VNRecognizedTextObservation *observation in textRequest.results) {
            VNRecognizedText *candidate = [[observation topCandidates:1] firstObject];
            if (!candidate) continue;
            [texts addObject:@{ @"text": candidate.string, @"confidence": @(candidate.confidence), @"box": Box(observation.boundingBox) }];
        }
        NSMutableArray *faces = [NSMutableArray array];
        for (VNFaceObservation *observation in faceRequest.results) {
            [faces addObject:@{ @"confidence": @(observation.confidence), @"box": Box(observation.boundingBox) }];
        }
        NSDictionary *payload = @{
            @"image": imagePath.lastPathComponent,
            @"width": @(CGImageGetWidth(cgImage)),
            @"height": @(CGImageGetHeight(cgImage)),
            @"text": texts,
            @"faces": faces
        };
        NSData *output = [NSJSONSerialization dataWithJSONObject:payload options:NSJSONWritingPrettyPrinted error:&error];
        if (!output) {
            fprintf(stderr, "%s\n", error.localizedDescription.UTF8String);
            return 1;
        }
        fwrite(output.bytes, 1, output.length, stdout);
        fputc('\n', stdout);
    }
    return 0;
}
