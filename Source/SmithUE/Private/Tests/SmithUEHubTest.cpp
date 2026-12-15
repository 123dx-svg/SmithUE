// Copyright 2026, 123dx-svg. MIT License.
#include "UI/SmithUEHub.h"
#include "Misc/AutomationTest.h"

#if WITH_DEV_AUTOMATION_TESTS
IMPLEMENT_SIMPLE_AUTOMATION_TEST(FSmithUEHubTest, "SmithUE.Compatibility.Hub",
    EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FSmithUEHubTest::RunTest(const FString& Parameters)
{
    TestEqual(TEXT("Local engine and proxy path"), SmithUEHub::Dashboard(TEXT("http://127.0.0.1:9032/art"), true),
        FString::Printf(TEXT("http://127.0.0.1:9032/art/?engine=%d.%d"), ENGINE_MAJOR_VERSION, ENGINE_MINOR_VERSION));
    TestTrue(TEXT("HTTP opt-in"), SmithUEHub::Dashboard(TEXT("http://example.invalid"), false).IsEmpty());
    TestTrue(TEXT("No credentials"), SmithUEHub::Dashboard(TEXT("https://a:b@example.invalid"), true).IsEmpty());
    TestTrue(TEXT("No query"), SmithUEHub::Dashboard(TEXT("https://example.invalid/?x=1"), false).IsEmpty());
    TestTrue(TEXT("No files"), SmithUEHub::Dashboard(TEXT("file:///local"), true).IsEmpty());
    return true;
}
#endif
