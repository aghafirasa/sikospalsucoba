import '../../../data/repositories/booking_repository.dart';
import '../../../domain/models/record.dart';
import '../../core/async_view_model.dart';

class BookingListViewModel extends AsyncViewModel<List<RecordData>> {
  BookingListViewModel(this.repository);
  final BookingRepository repository;
  String? status;
  Future<void> load() async => run(() => repository.list(status: status));
  Future<void> filter(String? next) async {
    status = next;
    await load();
  }
}

class BookingDetailViewModel extends AsyncViewModel<RecordData> {
  BookingDetailViewModel(this.repository, this.id);
  final BookingRepository repository;
  final int id;
  Future<bool> load() => run(() => repository.get(id));
  Future<bool> cancel() => run(() async {
    await repository.cancel(id);
    return repository.get(id);
  });
}

class BookingFormViewModel extends AsyncViewModel<RecordData> {
  BookingFormViewModel(this.repository);
  final BookingRepository repository;
  Future<bool> submit(int typeId, String startsOn, int months) =>
      run(() => repository.submit(typeId, startsOn, months));
  Future<bool> reschedule(int id, String startsOn) =>
      run(() => repository.edit(id, startsOn));
}
